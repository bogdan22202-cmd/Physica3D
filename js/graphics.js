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
        throw Error('Браузер заблокировал WebGL для этой страницы после сброса графики. Закрой вкладки игры, полностью выйди из браузера и открой игру снова.');
      }
    }
  }finally{
    canvas.removeEventListener('webglcontextcreationerror',failed);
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
  return url.href;
}
