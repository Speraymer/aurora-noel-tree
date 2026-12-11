import { song } from "./song.js";
import { React, ReactDOM, HandTracking } from './assets/index-BsbVDg-x.js?photo=2';
import { createWorld } from './assets/scene-C8jJEz2G.js?edition=evergreen';
const byId = id => document.getElementById(id);
const frames = Array.from({length:4}, (_,i)=>({id:'frame-'+i}));
const paths = {
  music:'M9 17V6l11-2v11 M9 17c0 3-6 4-6 1s6-4 6-1 M20 15c0 3-6 4-6 1s6-4 6-1',
  pause:'M8 5v14 M16 5v14',
  camera:'M7 12V6a1.4 1.4 0 012.8 0v5-7a1.4 1.4 0 012.8 0v7-6a1.4 1.4 0 012.8 0v7-4a1.4 1.4 0 012.8 0v7c0 4-2.5 6.5-6.1 6.5-2 0-3.4-.7-4.7-2.4L3.8 14c-1.1-1.6.8-3.2 2-1.8L7 13.4z'
};
function icon(id, type){byId(id).innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[type]+'"/></svg>'}
for(const id of ['music','camera']) icon(id,id);
function label(button, text){button.title=text;button.setAttribute('aria-label',text)}
let noticeTimer;
function notice(text){clearTimeout(noticeTimer);byId('notice').textContent=text;if(text)noticeTimer=setTimeout(()=>byId('notice').textContent='',4200)}
const player=byId('player'), music=byId('music');
const ambient='audio/silent-night-music-box.mp3', personal=song;
const hand={current:{present:false,gesture:'idle'}}, energy={current:0};
let ctx, analyser, bands, sampling=0, track=ambient;
function sample(){analyser.getByteFrequencyData(bands);let total=0;for(const level of bands) total+=level;energy.current=Math.min(1,total/(bands.length*72));sampling=requestAnimationFrame(sample)}
function reflect(){
  const playing=!player.paused && !player.ended;
  icon('music',playing?'pause':'music');label(music,playing?'暂停音乐':'播放音乐');music.setAttribute('aria-pressed',String(playing));
  if(!playing){cancelAnimationFrame(sampling);sampling=0;energy.current=0}
  else if(analyser&&!sampling)sample();
}
async function toggleTrack(src){
  if(track===src&&!player.paused){player.pause();return}
  if(track!==src){player.pause();track=src;player.src=src;player.loop=src===ambient}
  try{
    unlockAudio();
    await player.play();
  }catch(e){if(e.name!=='AbortError'){notice('这首歌暂时无法播放');if(track===personal){track=ambient;player.src=ambient;player.loop=true;reflect()}}}
}
function unlockAudio(){
  if(location.protocol==='file:' || !window.AudioContext)return;
  try{
    if(!ctx){
      ctx=new AudioContext();
      analyser=ctx.createAnalyser();analyser.fftSize=256;
      bands=new Uint8Array(analyser.frequencyBinCount);
      analyser.connect(ctx.destination);
      ctx.createMediaElementSource(player).connect(analyser);
    }
    if(ctx.state==='suspended')ctx.resume().catch(()=>{});
  }catch{}
}
window.addEventListener('noel-audio-unlock',unlockAudio,{once:true});
player.volume=.53;
for(const e of ['playing','pause','ended','error']) player.addEventListener(e,reflect);
music.onclick=()=>toggleTrack(track);
byId('song-hint').hidden = !personal;
const guide=byId('guide');
document.addEventListener('pointerdown',e=>{if(guide.open&&!guide.contains(e.target))guide.open=false});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&guide.open){guide.open=false;guide.querySelector('summary').focus()}});
if(matchMedia('(pointer:coarse)').matches)byId('hint').textContent='拖动旋转　双指缩放　长按绽放';
function updateCountdown(){
  const now=new Date();
  const today=now.getMonth()===11 && now.getDate()===25;
  byId('count-label').textContent=today?'今天是圣诞节':'距离圣诞节';
  byId('count').hidden=today;
  if(today)return;
  const christmas=new Date(now.getFullYear()+(now.getMonth()===11&&now.getDate()>25?1:0),11,25);
  const minutes=Math.ceil((christmas-now)/60000);
  byId('count').textContent=Math.floor(minutes/1440)+' 天　'+Math.floor(minutes%1440/60)+' 时　'+minutes%60+' 分';
}
updateCountdown();setInterval(updateCountdown,1000);
const camera=byId('camera'), cameraRoot=ReactDOM.createRoot(byId('tracking'));
const preview = byId('preview');
const tracking = byId('tracking');
function showPreview(open) {
  tracking.classList.toggle('expanded', open);
  preview.setAttribute('aria-expanded', String(open));
  preview.textContent = open ? '收起画面' : '展开画面';
}
preview.onclick = () => showPreview(!tracking.classList.contains('expanded'));
let cameraOn=false;
function cameraStatus(value){
  if(!cameraOn)return;
  if(value==='error'||value==='local'){setCamera(false);notice('摄像头暂时不可用');return}
  label(camera,value==='loading'?'正在开启摄像头':'关闭手势');
}
const gestureNames={idle:'请将手放入镜头',fist:'握拳 · 左右转树',zoom:'双指 · 上移拉近，下移拉远',hover:'指尖 · 指向相框',viewing:'相框已放大 · 移开指尖收回',open:'星光绽放 · 食指尖对准相框可放大',pinch:'捏合中 · 靠近树上的粉光',holding:'已抓住光粉 · 移动指尖，松手放回'};
const gestureLabel=byId('gesture-label');
function onGesture(value){
  const text=gestureNames[value] || gestureNames.idle;
  if(cameraOn && gestureLabel.textContent!==text)gestureLabel.textContent=text;
}
function setCamera(enabled){
  gestureLabel.hidden=!enabled;
  gestureLabel.textContent=gestureNames.idle;
  showPreview(false);
  preview.hidden = !enabled;
  cameraOn=enabled;camera.setAttribute('aria-pressed',String(enabled));label(camera,enabled?'关闭手势':'开启手势');
  cameraRoot.render(enabled?React.createElement(HandTracking,{currentHand:hand,onStatus:cameraStatus}):null);
}
camera.onclick=()=>setCamera(!cameraOn);
function enterScene(){
  byId('notice').textContent='';
  if(window.entryChoice==='camera')setCamera(true);
const reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;
try{
  const world=createWorld(byId('world'),{lite:reduced,config:{spin:!reduced,particles:reduced?2500:7200,boxes:36,bells:78,primary:'#ffe1a3',accent:'#c66768',box1:'#873847',box2:'#40675e',bellColor:'#e3b56c'},hand,audio:energy,onGesture,onStatus:()=>{},onPhoto:id=>{if(id==='vinyl'&&personal)toggleTrack(personal)}});
  world.photos(frames);window.addEventListener('pagehide',()=>world.dispose(),{once:true});
}catch(e){byId('camera').hidden=true;console.error(e);byId('notice').textContent='三维场景未能加载，请开启浏览器图形加速后刷新页面。'}
reflect();
}
if(window.entryChoice)enterScene();
else window.addEventListener('noel-enter',enterScene,{once:true});
