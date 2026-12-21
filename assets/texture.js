// Fluted glass over the light ribbons, plus pointer response for the project materials.
// Without WebGL the page keeps its CSS wave and frosted panel.
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  const FRAG = `precision highp float;
uniform sampler2D wave; uniform vec2 res, pointer; uniform vec4 panel; uniform float time, dpr, radius, closing;
float hash(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
float box(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
vec3 ribbons(vec2 px){
  vec2 uv=px/res;
  float narrow=clamp(720.*dpr/res.x,1.,1.9);
  uv.x=(uv.x-.5)/narrow+.5;
  uv.y=(uv.y-mix(.18,.02,closing))/mix(.86,1.05,closing);
  vec2 d=(px-pointer)/(260.*dpr);
  uv+=d*exp(-dot(d,d))*.045;
  vec2 a=uv, b=vec2(1.-uv.x,uv.y+.09);
  a.y+=.035*sin(uv.x*5.+time*.42)+.014*sin(uv.x*13.-time*.6);
  a.x+=.02*sin(uv.y*6.+time*.3);
  b.y+=.05*sin(uv.x*4.-time*.33); b.x+=.03*sin(uv.y*5.-time*.24);
  float edge=smoothstep(.0,.2,uv.y)*(1.-smoothstep(.93,1.04,uv.y));
  vec3 c=texture2D(wave,clamp((a-.5)*.9+.5,0.,1.)).rgb+.42*texture2D(wave,clamp((b-.5)*.8+.5,0.,1.)).rgb;
  return c*edge;
}
void main(){
  vec2 px=vec2(gl_FragCoord.x,res.y-gl_FragCoord.y), uv=px/res;
  vec3 ground=mix(vec3(.045,.085,.16),vec3(.02,.028,.07),smoothstep(0.,.5,uv.x*.4+uv.y*.6));
  ground=mix(ground,vec3(.085,.06,.14),smoothstep(.45,1.,uv.x*.5+uv.y*.5)*.7);
  if(closing>.5) ground=vec3(.012,.016,.032);
  vec2 mid=panel.xy+panel.zw*.5;
  float sd=closing>.5?-60.*dpr:box(px-mid,panel.zw*.5,radius);
  float inside=1.-smoothstep(-1.,1.,sd);
  vec3 c;
  if(inside>0.){
    float w=(closing>.5?40.:28.)*dpr;
    float r=fract((px.x-panel.x)/w)*2.-1.;
    float lens=r*abs(r);
    float rim=smoothstep(-22.*dpr,0.,sd);
    float bend=lens*w*(closing>.5?1.15:1.5)+rim*rim*(px.x<mid.x?-1.:1.)*30.*dpr;
    vec2 o=vec2(bend,0.); float ca=1.+.16;
    vec3 g=vec3(ribbons(px+o*ca).r,ribbons(px+o).g,ribbons(px+o/ca).b);
    g=ground*1.5+g*(closing>.5?.95:.6);
    g*=.8+.2*sqrt(max(0.,1.-r*r));
    g+=vec3(.55,.75,1.)*(smoothstep(.82,1.,r)*.05+smoothstep(-.86,-1.,r)*.02);
    // Cap brightness behind text so white copy always clears 4.5:1.
    float cap=closing>.5?mix(.26,1.,smoothstep(.42,.72,uv.x)*step(720.*dpr,res.x)):.36;
    g=cap*(1.-exp(-g/cap));
    g+=vec3(.6,.8,1.)*smoothstep(-2.5*dpr,0.,sd)*.35;
    c=g;
    if(inside<1.) c=mix(ground+ribbons(px),c,inside);
  } else {
    c=ground+ribbons(px)*(1.-.35*exp(-sd/(26.*dpr)));
  }
  c+=(hash(gl_FragCoord.xy)-.5)*.055;
  gl_FragColor=vec4(c,1.);
}`;
  const image = new Image();
  image.src = new URL('wave.webp', document.currentScript.src);
  // Shrink the artwork with the browser's filter first: sampling it raw makes jagged ribbons.
  const art = document.createElement('canvas');

  function mount(host, isClosing) {
    const canvas = document.createElement('canvas');
    canvas.className = 'glass-gl';
    canvas.setAttribute('aria-hidden', 'true');
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
    if (!gl) return;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.warn('Glass shader unavailable'); return; }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(program, 0, 'p');
    gl.vertexAttribPointer(gl.getAttribLocation(program, 'p'), 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, art);
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const u = name => gl.getUniformLocation(program, name);
    const at = { res: u('res'), pointer: u('pointer'), panel: u('panel'), time: u('time'), dpr: u('dpr'), radius: u('radius') };
    gl.uniform1f(u('closing'), isClosing ? 1 : 0);
    host.prepend(canvas);

    const panel = host.querySelector('.hero-panel');
    const aim = [-9999, -9999], now = [-9999, -9999];
    let ratio = 1, clock = 8, last = 0, frame = 0, visible = true, lost = false;
    function draw() {
      if (lost) return;
      gl.uniform2f(at.pointer, now[0] * ratio, now[1] * ratio);
      gl.uniform1f(at.time, isClosing && !reduce.matches ? 8 + host.getBoundingClientRect().top / 260 : clock);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    function measure() {
      const box = host.getBoundingClientRect();
      if (!box.width) return;
      ratio = Math.min(devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(box.width * ratio); canvas.height = Math.round(box.height * ratio);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(at.res, canvas.width, canvas.height); gl.uniform1f(at.dpr, ratio);
      if (panel) {
        const p = panel.getBoundingClientRect();
        gl.uniform4f(at.panel, (p.left - box.left) * ratio, (p.top - box.top) * ratio, p.width * ratio, p.height * ratio);
        gl.uniform1f(at.radius, parseFloat(getComputedStyle(panel).borderTopLeftRadius) * ratio);
      }
      draw();
    }
    const playing = () => !isClosing && visible && !lost && !reduce.matches && !host.classList.contains('paused');
    function tick(t) {
      frame = 0;
      if (!playing()) return;
      // About 30 frames a second is enough for slow light and is kinder to laptops.
      if (t - last > 30) {
        clock += Math.min(t - last, 100) / 1000; last = t;
        now[0] += (aim[0] - now[0]) * .12; now[1] += (aim[1] - now[1]) * .12;
        draw();
      }
      frame = requestAnimationFrame(tick);
    }
    const wake = () => { if (!frame && playing()) frame = requestAnimationFrame(tick); };
    const sizes = new ResizeObserver(measure);
    sizes.observe(host); if (panel) sizes.observe(panel);
    measure();
    host.classList.add('gl');
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); }).observe(host);
    new MutationObserver(wake).observe(host, { attributes: true, attributeFilter: ['class'] });
    reduce.addEventListener('change', () => { draw(); wake(); });
    canvas.addEventListener('webglcontextlost', () => { lost = true; host.classList.remove('gl'); canvas.remove(); });
    if (isClosing) {
      let queued = false;
      addEventListener('scroll', () => {
        if (queued || !visible || reduce.matches) return;
        queued = true;
        requestAnimationFrame(() => { queued = false; draw(); });
      }, { passive: true });
    } else {
      host.addEventListener('pointermove', event => {
        if (event.pointerType !== 'mouse') return;
        const box = host.getBoundingClientRect();
        aim[0] = event.clientX - box.left; aim[1] = event.clientY - box.top;
        if (now[0] < -999) { now[0] = aim[0]; now[1] = aim[1]; }
      }, { passive: true });
    }
    wake();
  }

  image.decode().then(() => {
    art.width = Math.min(image.naturalWidth, Math.max(1024, Math.round(innerWidth * Math.min(devicePixelRatio || 1, 1.5))));
    art.height = image.naturalHeight;
    const pen = art.getContext('2d');
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(image, 0, 0, art.width, art.height);
    const hero = document.querySelector('.hero'), closing = document.querySelector('.closing');
    if (hero) mount(hero, false);
    if (closing) mount(closing, true);
  }).catch(() => {});

  for (const mat of document.querySelectorAll('.mat')) {
    const card = mat.closest('.project-card');
    card.addEventListener('pointermove', event => {
      if (event.pointerType !== 'mouse' || reduce.matches) return;
      const box = card.getBoundingClientRect();
      mat.style.setProperty('--px', ((event.clientX - box.left) / box.width * 2 - 1).toFixed(3));
      mat.style.setProperty('--py', ((event.clientY - box.top) / box.height * 2 - 1).toFixed(3));
    }, { passive: true });
    card.addEventListener('pointerleave', () => { mat.style.removeProperty('--px'); mat.style.removeProperty('--py'); });
  }
})();
