// Контекст запрашиваем сами: ошибка конструктора Three.js может возникнуть
// и после успешного запуска WebGL 2.
export function startGraphics(canvas,Renderer){
  let gl,reason='';
  const failed=e=>{if(e.statusMessage)reason=e.statusMessage;};
  canvas.addEventListener('webglcontextcreationerror',failed);
  try{
    for(const powerPreference of ['high-performance','default']){
      try{
        gl=canvas.getContext('webgl2',{alpha:true,antialias:false,powerPreference});
      }catch(e){reason=e.message;}
      if(gl)break;
      if(/was blocked/i.test(reason)){
        const e=Error('Браузер заблокировал WebGL после сброса графики. Нажми Ctrl+R или кнопку обновления браузера. Если ошибка повторится, полностью перезапусти браузер.');
        e.blocked=true;
        throw e;
      }
    }
  }finally{
    canvas.removeEventListener('webglcontextcreationerror',failed);
  }
  // После нескольких падений Chrome выключает WebGL во всех вкладках до полного перезапуска: обновление страницы не помогает.
  if(!gl&&/= Disabled|BindToCurrentSequence/i.test(reason)){
    const e=Error('Браузер выключил 3D-графику во всех вкладках, обычно после прежних сбоев. Его нужно полностью перезапустить: вставь chrome://restart в адресную строку и нажми Enter. Вкладки откроются снова. Если не поможет, включи в настройках браузера аппаратное ускорение.');
    e.restart=true;
    throw e;
  }
  if(!gl)throw Error('Не удалось запустить WebGL 2. Закрой другие 3D-вкладки и перезапусти браузер. В Chrome проверь chrome://gpu.'+(reason?' '+reason.slice(0,300):''));
  if(gl.isContextLost())throw Error('При запуске потеряна связь с видеокартой. Перезапусти браузер.');
  if(!gl.getExtension('EXT_color_buffer_float'))throw Error('WebGL 2 запущен, но для физики воды недоступно расширение EXT_color_buffer_float.');
  try{
    return new Renderer({canvas,context:gl,antialias:false});
  }catch(e){
    throw Error('WebGL 2 запущен. Ошибка инициализации Three.js — '+(e.message||String(e)),{cause:e});
  }
}

export function lightURL(href){
  const url=new URL(href);
  url.searchParams.set('g','0');
  url.searchParams.set('safe','1');
  return url.href;
}

// Не ставим сотни шагов симуляции в очередь, пока GPU занят предыдущими.
export async function warmGPU(gl,sim,count,batch,frame,progress){
  for(let i=0;i<count;){
    const end=Math.min(i+batch,count);
    if(gl.isContextLost())throw Error('Сброс графики при запуске');
    for(;i<end;i++)sim.step();
    const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
    if(!fence)throw Error('Не удалось проверить готовность видеокарты');
    try{
      gl.flush();
      do {
        await frame();
        if(gl.isContextLost())throw Error('Сброс графики при запуске');
        const status=gl.clientWaitSync(fence,0,0);
        if(status===gl.WAIT_FAILED)throw Error('Ошибка ожидания видеокарты');
        if(status!==gl.TIMEOUT_EXPIRED)break;
      }while(true);
    }finally{gl.deleteSync(fence);}
    progress(i/count);
  }
}

// Сетка существующего острова имеет приоритет над экономией памяти.
export function recoveryGrid(requested,saved,recovery){
  if(!recovery)return requested;
  return saved?.N ?? Math.min(requested,512);
}
export function recoveryDpr(dpr,w,h){
  return Math.min(dpr,1,Math.sqrt(921600/Math.max(1,w*h)));
}
