const config = JSON.parse(document.querySelector('#build').textContent)
const gate = document.querySelector('#gate')
const field = document.querySelector('#code')
const show = document.querySelector('#show')
const enter = document.querySelector('#enter')
const feedback = document.querySelector('#feedback')
const encoder = new TextEncoder()
const request = window.fetch.bind(window)
const base = new URL('./', document.baseURI)
const assetRoot = new URL('assets/assets/',base).href
const video = 'assets/assets/phones/glass.mp4'
const status = (text, busy=true) => {
  feedback.classList.toggle('busy',busy)
  feedback.textContent=text
}
show.onclick=()=>{
  const hidden=field.type==='password'
  field.type=hidden?'text':'password'
  show.textContent=hidden?'ซ่อน':'แสดง'
}

async function unlock(code) {
  const secret = await crypto.subtle.importKey('raw',encoder.encode(code),'PBKDF2',false,['deriveKey'])
  const key = await crypto.subtle.deriveKey({
    name:'PBKDF2',hash:'SHA-256',iterations:config.iterations,
    salt: Uint8Array.from(atob(config.salt), ch=>ch.charCodeAt(0))
  },secret,{name:'AES-GCM',length:256},false,['decrypt'])
  async function read(name) {
    const res=await request(new URL(config.release+'/'+name+'.bin',base))
    if(!res.ok) throw new Error('Download failed: '+res.status)
    const bytes=new Uint8Array(await res.arrayBuffer())
    return crypto.subtle.decrypt({
      name:'AES-GCM',iv:bytes.subarray(0,12),additionalData:encoder.encode(name)
    },key,bytes.subarray(12))
  }
  await read('start')
  return read
}

async function launch(read) {
  const [compressed,clip] = await Promise.all([read('app'),read(video)])
  const source = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'))
  const app = URL.createObjectURL(new Blob([await new Response(source).arrayBuffer()],{type:'text/javascript'}))
  window.letDemoVideo=URL.createObjectURL(new Blob([clip],{type:'video/mp4'}))
  // Flutter fetches image assets on demand. Limit the wrapper to this project's media.
  window.fetch=async (input,options)=>{
    const url = new URL(input instanceof Request?input.url:input,base)
    if(url.href.startsWith(assetRoot) && /^(phones|art)\//.test(url.href.slice(assetRoot.length))) {
      const name=url.pathname.slice(base.pathname.length)
      const data=await read(name)
      const mime=({jpg:'image/jpeg',webp:'image/webp',png:'image/png'})[name.split('.').pop()]
      return new Response(data,{headers:{'Content-Type':mime,'Content-Length':String(data.byteLength)}})
    }
    return request(input,options)
  }
  const flutter=window._flutter
  flutter.buildConfig=config.flutter
  flutter.buildConfig.builds[0].mainJsPath=app
  window.addEventListener('flutter-first-frame',()=>{
    gate.remove()
    URL.revokeObjectURL(app)
  },{once:true})
  await flutter.loader.load({config:{canvasKitBaseUrl:new URL('canvaskit/',base).href}})
}

let retry=false
gate.querySelector('form').onsubmit=async e=>{
  e.preventDefault()
  if(retry) {location.reload();return}
  if(enter.disabled) return
  if(!crypto?.subtle || !window.DecompressionStream){
    status('กรุณาเปิดลิงก์ HTTPS ใน Chrome, Edge หรือ Safari รุ่นใหม่',false)
    return
  }
  enter.disabled=true
  status('กำลังตรวจรหัส…')
  let read
  try {
    read=await unlock(field.value.trim())
  }catch(err){
    status(err.name==='OperationError'?'รหัสไม่ถูกต้อง กรุณาลองอีกครั้ง':'ตรวจรหัสไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง',false)
    field.value=''
    enter.disabled=false
    field.focus()
    return
  }
  field.value=''
  field.disabled=true
  show.disabled=true
  status('กำลังโหลดเดโมและคลิปตัวอย่าง…')
  const recover=()=>{
    if(!gate.isConnected) return
    retry=true
    enter.disabled=false
    enter.firstElementChild.textContent='โหลดใหม่'
    status('เปิดเดโมไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วโหลดใหม่',false)
  }
  setTimeout(recover,45000)
  try {await launch(read)} catch {recover()}
}
