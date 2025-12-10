import { initializeApp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js";
import {
    getAuth,
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    signOut as fbSignOut,
    updateProfile,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";
import {
    getDatabase,
    ref,
    get,
    set,
    onValue,
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-database.js";

// TODO: Replace with your Firebase project config (copy from Firebase console -> SDK setup)
const firebaseConfig = {
    apiKey: "AIzaSyCC-2pgfivLvReCCGUtgLS7RyS0ukA5xmI",
    authDomain: "ddaxitd-dee22.firebaseapp.com",
    databaseURL: "https://ddaxitd-dee22-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "ddaxitd-dee22",
    storageBucket: "ddaxitd-dee22.firebasestorage.app",
    messagingSenderId: "622140153442",
    appId: "1:622140153442:web:bbbbec152b346add623b3b"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);
const usernameRegex = /^[a-zA-Z0-9_-]{3,24}$/;

let leaderboardUnsubscribe = null;

function $(id){ return document.getElementById(id); }

function showMessage(msg, isError = false){
    const el = $("message");
    if(!el) return;
    el.style.display = 'block';
    el.style.background = isError ? '#ffdddd' : '#e8ffea';
    el.style.border = isError ? '1px solid #ffb6b6' : '1px solid #bfeecb';
    el.style.color = isError ? '#800' : '#064';
    el.textContent = msg;
}

function clearMessage(){
    const el = $("message");
    if(!el) return;
    el.style.display = 'none';
    el.textContent = '';
}

async function registerUser(){
    clearMessage();

    // Register using email + password only. Derive a displayName for the leaderboard.
    const email = ($("email")?.value || '').trim();
    const password = ($("password")?.value || '');

    if(!email || !password){ showMessage('Enter email and password.', true); return; }

    try{
        // create auth user
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        const user = cred.user;

        // derive a safe displayName from the email local part
        let derived = (email.split('@')[0] || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0,24);
        if(!derived){
            derived = 'user' + (user.uid?.slice(0,6) || Math.floor(Math.random()*10000));
        }

        // set displayName on the Firebase Auth user
        await updateProfile(user, { displayName: derived });

        // store minimal user record under users/{uid} so leaderboard can read displayName
        const userRef = ref(db, `users/${user.uid}`);
        await set(userRef, { uid: user.uid, displayName: derived, email: user.email || null, createdAt: Date.now() });

        showMessage('Registration successful. You are signed in.');
        updateCurrentUserDisplay(user.displayName || user.email || user.uid);
    }
    catch(err){
        console.error('registerUser error', err);
        showMessage(err?.message || String(err), true);
    }
}

async function loginUser(){
    clearMessage();

    const email = ($("email")?.value || '').trim();
    const password = ($("password")?.value || '');

    if(!email || !password){ showMessage('Enter email and password.', true); return; }

    try{
        const cred = await signInWithEmailAndPassword(auth, email, password);
        const user = cred.user;

        showMessage('Login successful.');
        updateCurrentUserDisplay(user.displayName || user.email || user.uid);
    }
    catch(err){
        console.error('loginUser error', err);
        showMessage(err?.message || String(err), true);
    }
}


async function loadLeaderboard(){
    const wrap = $("leaderboardWrap");
    const tableBody = $("leaderboard")?.querySelector('tbody');
    if(!wrap || !tableBody) return;

    try{
        // detach previous listener if any
        if(typeof leaderboardUnsubscribe === 'function'){
            try{ leaderboardUnsubscribe(); }catch(e){}
            leaderboardUnsubscribe = null;
        }

        const usersRef = ref(db, 'users');
        // attach a realtime listener; this returns an unsubscribe function
        leaderboardUnsubscribe = onValue(usersRef, (snap) => {
            // DEBUG: show raw snapshot value so developer can see DB shape
            console.log('loadLeaderboard snapshot:', snap.val());

            tableBody.innerHTML = '';
            if(!snap || !snap.exists()){
                tableBody.innerHTML = '<tr><td colspan="2" style="padding:6px;color:#666;">No users</td></tr>';
                return;
            }

            const list = [];
            snap.forEach(child => {
                const key = child.key;
                const data = child.val() || {};

                // Prefer an explicit username/displayName field first.
                // If the DB node is keyed by uid, use the stored displayName so users see friendly names.
                const label = data.username
                    || data.displayName
                    || data.name
                    || data.email
                    || key;

                // Accept several shapes:
                //  - top-level petAge or age
                //  - nested under petStats.petAge or petStats.age
                const rawAge =
                    (data.petAge !== undefined) ? data.petAge :
                    (data.age !== undefined) ? data.age :
                    (data.petStats && data.petStats.petAge !== undefined) ? data.petStats.petAge :
                    (data.petStats && data.petStats.age !== undefined) ? data.petStats.age :
                    0;

                const petAge = Number(rawAge) || 0;

                list.push({ username: label, petAge });
            });

            // sort descending by petAge
            list.sort((a,b) => b.petAge - a.petAge);

            for(const item of list){
                const tr = document.createElement('tr');
                tr.innerHTML = `<td style="padding:6px;border-bottom:1px solid #f0f0f0;">${item.username}</td>` +
                               `<td style="padding:6px;border-bottom:1px solid #f0f0f0;">${item.petAge}</td>`;
                tableBody.appendChild(tr);
            }
        }, (err) => {
            console.error('loadLeaderboard onValue error', err);
            showMessage('Failed to load leaderboard: ' + (err?.message || err), true);
        });
    }
    catch(err){
        console.error('loadLeaderboard error', err);
        showMessage('Failed to initialize leaderboard: ' + (err?.message || err), true);
    }
}


async function signOutUser(){
    try{
        await fbSignOut(auth);
        showMessage('Signed out.');
        updateCurrentUserDisplay('none');
    }
    catch(err){
        console.error('signOut error', err);
        showMessage('Sign out failed: ' + (err?.message || err), true);
    }
}

function updateCurrentUserDisplay(s){
    const el = $("currentUser"); if(!el) return; el.textContent = s || 'none';
}

function wireUi(){
    const log = $("loginBtn");
    const out = $("signoutBtn");
    const goto = $("leaderboardPageBtn");
    const back = $("backBtn");

    if(log) log.addEventListener('click', loginUser);
    if(out) out.addEventListener('click', signOutUser);
    if(goto) goto.addEventListener('click', () => { window.location.href = 'leaderboard.html'; });
    if(back) back.addEventListener('click', () => { window.location.href = 'index.html'; });

    onAuthStateChanged(auth, (u) => {
        const wrap = $("leaderboardWrap");
        // If this page has a leaderboardWrap element we are on leaderboard.html
        if(wrap){
            if(u){
                updateCurrentUserDisplay(u.displayName || u.email || u.uid);
                // show leaderboard UI and attach realtime listener
                wrap.style.display = 'block';
                loadLeaderboard();
            }
            else{
                // not signed in -> detach listener and redirect to login page
                if(typeof leaderboardUnsubscribe === 'function'){ leaderboardUnsubscribe(); leaderboardUnsubscribe = null; }
                window.location.href = 'index.html';
            }
        }
        else{
            // on index.html (or other pages without leaderboardWrap)
            updateCurrentUserDisplay(u ? (u.displayName || u.email || u.uid) : 'none');
            // enable/disable leaderboard navigation button if present
            if(goto) goto.disabled = !u;
            // if signed out, also clear any active listener
            if(!u && typeof leaderboardUnsubscribe === 'function'){ leaderboardUnsubscribe(); leaderboardUnsubscribe = null; }
        }
    });
}

window.loginUser = loginUser;
window.signOutUser = signOutUser;

document.addEventListener('DOMContentLoaded', () => {
    wireUi();
});