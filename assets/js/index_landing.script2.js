  function toggleMobileMenu(){ document.getElementById('mMenu').classList.toggle('hidden'); }

  let authMode = 'login';
  function openAuth(mode){ authMode = mode || 'login'; syncAuthUI(); document.getElementById('authModal').classList.remove('hidden'); }
  function closeAuth(){ document.getElementById('authModal').classList.add('hidden'); }
  function toggleAuth(){ authMode = (authMode === 'login') ? 'signup' : 'login'; syncAuthUI(); }
  function syncAuthUI(){
    const title=document.getElementById('authTitle');
    const sub=document.getElementById('authSub');
    const btn=document.getElementById('authBtn');
    const t=document.getElementById('toggleText');
    if(authMode==='signup'){ title.textContent='Create Account'; sub.textContent='Start free trial with safe limits.'; btn.textContent='Create Account'; t.textContent='Already have account?'; }
    else { title.textContent='Login'; sub.textContent='Use your email to continue.'; btn.textContent='Login'; t.textContent='New here?'; }
  }
  function googleLogin(){
    // TODO: Cognito Hosted UI redirect here
    // window.locati
