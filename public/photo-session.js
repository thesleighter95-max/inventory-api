(function(){
  const root=window.parent&&window.parent!==window?window.parent:window;
  function readSession(){try{const raw=root.localStorage.getItem('inv_sess_v1');if(!raw)return null;return JSON.parse(decodeURIComponent(escape(atob(raw))))}catch(e){return null}}
  function saveSession(username,name,token,expiresIn){const previous=readSession()||{};const session={n:name||previous.n||username,u:username,a:false,exp:Date.now()+(Number(expiresIn)||31536000)*1000,t:token};root.localStorage.setItem('inv_sess_v1',btoa(unescape(encodeURIComponent(JSON.stringify(session)))))}
  async function renewSession(){
    const cap=root.Capacitor||window.Capacitor,plugin=cap&&cap.Plugins&&cap.Plugins.NativeBiometric,server='https://pda-mini-mataram.vercel.app';
    if(!plugin)throw new Error('Sesi foto berakhir. Login ulang diperlukan karena fitur Ingat Saya tidak tersedia di APK ini.');
    const saved=await plugin.isCredentialsSaved({server});
    if(!saved||saved.isSaved!==true)throw new Error('Sesi foto berakhir. Login ulang diperlukan. Aktifkan Ingat Saya agar pemulihan otomatis tersedia.');
    await plugin.verifyIdentity({reason:'Verifikasi untuk memulihkan sesi foto DSH',title:'Verifikasi DSH'});
    const credentials=await plugin.getCredentials({server});
    if(!credentials||!credentials.username||!credentials.password)throw new Error('Kredensial tersimpan tidak lengkap. Silakan login kembali.');
    const response=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:credentials.username,password:credentials.password,clientPlatform:'android'}),cache:'no-store'});
    const data=await response.json().catch(()=>({}));
    if(!response.ok||!data.success||!data.accessToken)throw new Error(data.message||'Sesi tidak dapat dipulihkan. Silakan login kembali.');
    saveSession(credentials.username,data.namaLengkap||credentials.username,data.accessToken,data.expiresIn);return data.accessToken;
  }
  window.pdaPhotoFetch=async function(url,options){options=options||{};const session=readSession();let token=session&&session.t?String(session.t):'';if(!token)throw new Error('Sesi login tidak ditemukan. Silakan login kembali.');const send=t=>fetch(url,{...options,headers:{...(options.headers||{}),Authorization:'Bearer '+t},cache:'no-store'});let response=await send(token);if(response.status!==401)return response;token=await renewSession();response=await send(token);if(response.status===401)throw new Error('Sesi foto masih ditolak server setelah pemulihan. Silakan login kembali.');return response;};
})();