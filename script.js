/* Nahyan Ashraf portfolio. Plain JS with GSAP ScrollTrigger and Lenis (both in /vendor). */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = document.documentElement;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const smooth = t => t * t * (3 - 2 * t);

  if (calm) root.classList.add('calm');
  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ ignoreMobileResize: true });

  /* ---------- Smooth scrolling ---------- */
  let lenis = null;
  if (!calm) {
    lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 1 });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add(t => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
  }
  const goTo = y => lenis ? lenis.scrollTo(y, { duration: 1.6, easing: t => 1 - Math.pow(1 - t, 4) }) : scrollTo(0, y);

  /* ---------- Menu and anchor links ---------- */
  const nav = $('#nav'), toggle = $('#navToggle');
  const setMenu = open => {
    root.classList.toggle('menu-open', open);
    toggle.setAttribute('aria-expanded', open);
    toggle.textContent = open ? 'Close' : 'Menu';
    if (lenis) open ? lenis.stop() : lenis.start();
  };
  toggle.addEventListener('click', () => setMenu(!root.classList.contains('menu-open')));
  addEventListener('keydown', e => { if (e.key === 'Escape' && root.classList.contains('menu-open')) { setMenu(false); toggle.focus(); } });

  $$('a[href^="#"]').forEach(a => a.addEventListener('click', e => {
    const target = $(a.getAttribute('href'));
    if (!target) return;
    e.preventDefault();
    setMenu(false);
    goTo(target.getBoundingClientRect().top + scrollY);
    history.replaceState(null, '', a.getAttribute('href'));
    target.setAttribute('tabindex', '-1');
    target.style.outline = 'none';
    target.focus({ preventScroll: true });
  }));

  /* ---------- Hero fog (WebGL, drawn at low resolution because fog is soft) ---------- */
  const fogState = { intro: calm ? 0 : 1, scroll: 0 };

  function makeFog(canvas) {
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' });
    if (!gl) return null;
    const vs = 'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
    const fs = `precision mediump float;varying vec2 v;uniform float t,intro,scr,asp;uniform vec3 face;uniform sampler2D m;
      float h(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n(p);p=p*2.03+7.1;a*=.5;}return s;}
      void main(){
        vec2 p=vec2(v.x*asp,v.y)*2.1;
        float q=fbm(p+vec2(t*.05,-t*.02));
        float f=fbm(p+q*1.5+vec2(-t*.07,t*.015));
        float low=1.-smoothstep(0.,.75,v.y);
        float a=smoothstep(.34,.82,f)*(.42+.5*low)+low*low*.35;
        a*=.8*(1.-texture2D(m,v).r*.95);
        vec2 d=(v-face.xy)*vec2(asp,1.)/face.z;
        a*=smoothstep(.6,1.5,length(d)); // smoke parts around the face
        a=mix(a,1.,smoothstep(0.,1.,intro*1.25-(1.-f)*.25));
        a=mix(a,1.,smoothstep(0.,1.,scr*1.5-(1.-f)*.5));
        a=clamp(a,0.,1.);
        vec3 c=mix(mix(vec3(.17,.035,.05),vec3(.42,.07,.09),f),vec3(.043,.0235,.0275),max(smoothstep(0.,.8,scr),intro));
        gl_FragColor=vec4(c*a,a);}`;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const u = {}; ['t', 'intro', 'scr', 'asp', 'face'].forEach(k => u[k] = gl.getUniformLocation(prog, k));

    // The pointer wipes fog away: a tiny 2D canvas holds the trail and slowly refills.
    const trail = document.createElement('canvas'); trail.width = 128; trail.height = 72;
    const tc = trail.getContext('2d'); tc.fillStyle = '#000'; tc.fillRect(0, 0, 128, 72);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]
      .forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v));
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);

    let asp = 1, ptr = null, last = null, box = { width: 1, height: 1 };
    const resize = () => {
      box = { width: canvas.clientWidth, height: canvas.clientHeight };
      asp = box.width / box.height;
      canvas.width = Math.min(640, Math.round(box.width * .45));
      canvas.height = Math.max(1, Math.round(canvas.width / asp));
      gl.viewport(0, 0, canvas.width, canvas.height);
      // Face centre and radius, from the portrait's layout box (it sits centred, face 38% down)
      const pic = $('.hero-portrait'), size = pic.offsetWidth;
      gl.uniform3f(u.face, .5, 1 - (pic.offsetTop + size * .38) / box.height, size * .36 / box.height);
    };
    resize(); addEventListener('resize', resize);
    addEventListener('pointermove', e => { ptr = { x: e.clientX / box.width * 128, y: e.clientY / box.height * 72 }; }, { passive: true });

    return time => {
      tc.globalCompositeOperation = 'source-over';
      tc.fillStyle = 'rgba(0,0,0,.022)'; tc.fillRect(0, 0, 128, 72);
      if (ptr) {
        last = last || { ...ptr };
        const steps = Math.min(12, Math.ceil(Math.hypot(ptr.x - last.x, ptr.y - last.y) / 3));
        tc.globalCompositeOperation = 'lighter';
        for (let i = 1; i <= steps; i++) {
          const x = last.x + (ptr.x - last.x) * i / steps, y = last.y + (ptr.y - last.y) * i / steps;
          tc.save(); tc.translate(x, y); tc.scale(16 / 9 / asp, 1);
          const g = tc.createRadialGradient(0, 0, 0, 0, 0, 15);
          g.addColorStop(0, 'rgba(255,255,255,.3)'); g.addColorStop(1, 'rgba(255,255,255,0)');
          tc.fillStyle = g; tc.fillRect(-15, -15, 30, 30); tc.restore();
        }
        last = { ...ptr };
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, trail);
      gl.uniform1f(u.t, time); gl.uniform1f(u.intro, fogState.intro); gl.uniform1f(u.scr, fogState.scroll); gl.uniform1f(u.asp, asp);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  }

  // Run a frame callback only while its element is near the screen.
  const whileVisible = (el, fn) => {
    let on = false;
    new IntersectionObserver(([e]) => { on = e.isIntersecting; }).observe(el);
    gsap.ticker.add(t => { if (on) fn(t); });
  };

  const drawFog = makeFog($('#fog'));
  if (drawFog) calm ? requestAnimationFrame(() => drawFog(8)) : whileVisible($('.hero'), drawFog);

  /* ---------- Small demos (work with or without motion) ---------- */
  const dehaze = $('#dehaze'), range = $('input', dehaze);
  const setCut = v => dehaze.style.setProperty('--cut', v + '%');
  range.addEventListener('input', () => { gsap.killTweensOf(range); setCut(range.value); });

  const good = new Set('love loved loving like liked great good amazing awesome excellent brilliant best happy fast beautiful perfect nice fun wonderful fantastic helpful easy enjoy enjoyed cool smooth clean clear smart win thanks superb incredible impressive favourite favorite premium'.split(' '));
  const bad = new Set('hate hated bad terrible awful worst slow sad angry broken bug bugs ugly boring poor annoying horrible useless difficult hard fail failed failing disappointing disappointed expensive crash crashes wrong lag laggy confusing problem problems hazy'.split(' '));
  const flips = new Set(['not', 'never', 'no', "don't", "isn't", "wasn't", "can't", "didn't", "doesn't"]);
  const moodIn = $('#moodInput');
  const readMood = () => {
    const words = moodIn.value.toLowerCase().replace(/’/g, "'").match(/[\p{L}']+/gu) || [];
    let sum = 0; const box = $('#moodWords'); box.textContent = '';
    words.forEach((w, i) => {
      let s = good.has(w) ? 1 : bad.has(w) ? -1 : 0;
      if (!s) return;
      const near = words.slice(Math.max(0, i - 2), i).find(x => flips.has(x));
      if (near) s = -s;
      sum += s;
      const el = document.createElement('span');
      el.className = s > 0 ? 'pos' : 'neg';
      el.textContent = near ? near + ' ' + w : w;
      box.append(el);
    });
    $('#moodDot').style.transform = `translateX(${50 + clamp(sum / 3, -1, 1) * 50}%)`;
    const label = sum > 0 ? 'Positive' : sum < 0 ? 'Negative' : 'Neutral', out = $('#moodOut');
    if (out.textContent !== label) out.textContent = label;
  };
  moodIn.addEventListener('input', readMood); readMood();

  $('#copyMail').addEventListener('click', async e => {
    const b = e.currentTarget;
    try { await navigator.clipboard.writeText('nahyanashraf3878@gmail.com'); b.textContent = 'Email copied'; }
    catch { b.textContent = 'Select the address above to copy'; }
    setTimeout(() => { b.textContent = 'Copy email'; }, 2200);
  });

  const seen = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    seen.unobserve(e.target);
    e.target.classList.add('in');
    if (e.target.classList.contains('p-haze') && !calm)
      gsap.fromTo(range, { value: 4 }, { value: 58, duration: 2.2, ease: 'power3.inOut', onUpdate: () => setCut(range.value) });
  }), { threshold: 0.45 });
  $$('.project').forEach(p => seen.observe(p));

  /* ---------- Navigation state ---------- */
  const links = $$('.nav-links a');
  $$('main > section').forEach(s => {
    ScrollTrigger.create({ trigger: s, start: 'top 50%', end: 'bottom 50%', onToggle: t => {
      const a = links.find(l => l.hash === '#' + s.id);
      if (a) { a.classList.toggle('active', t.isActive); t.isActive ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'); }
    } });
  });
  let lastY = 0;
  addEventListener('scroll', () => {
    const y = scrollY;
    if (Math.abs(y - lastY) < 6) return;
    nav.classList.toggle('away', y > lastY && y > innerHeight * .5);
    lastY = y;
  }, { passive: true });

  if (calm) { ScrollTrigger.refresh(); return; }

  /* ---------- Hero ---------- */
  const letters = $$('.hero-word span');
  gsap.timeline({ defaults: { ease: 'power3.out' } })
    .to(fogState, { intro: 0, duration: 2.4, ease: 'power2.inOut' }, 0)
    .from(letters, { yPercent: 112, duration: 1.5, ease: 'expo.out', stagger: { each: .06, from: 'center' } }, .35)
    .from('.hero-disc', { scale: .5, opacity: 0, duration: 2 }, .5)
    .from('.hero-portrait img', { yPercent: 9, duration: 2.2 }, .4)
    .from('.hero-side > *', { y: 26, autoAlpha: 0, duration: 1, stagger: .07, clearProps: 'all' }, 1.2)
    .from('.hero-seal', { scale: 0, transformOrigin: '50% 50%', duration: 1.2, ease: 'back.out(1.6)', clearProps: 'transform' }, 1.7);

  gsap.timeline({ scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom bottom', scrub: true }, defaults: { ease: 'none', duration: 1 } })
    .to('.hero-word', { yPercent: -12 }, 0)
    .to('.hero-word span', { y: i => -Math.abs(i - 4) * innerHeight * .055 }, 0) // the word lifts off from both ends
    .to('.hero-portrait', { scale: 1.28 }, 0)
    .to('.hero-disc', { scale: 1.9 }, 0)
    .to('.seal-ring', { rotation: 240, svgOrigin: '60 60' }, 0)
    .to('.hero-left', { autoAlpha: 0, x: -70, duration: .4 }, 0)
    .to('.hero-right', { autoAlpha: 0, x: 70, duration: .4 }, 0)
    .to('.hero-seal', { autoAlpha: 0, duration: .25 }, .35)
    .to(fogState, { scroll: 1, duration: .8 }, .15)
    .to('.hero-veil', { opacity: 1, duration: .25 }, .7);

  gsap.fromTo('.about-photo img', { yPercent: 14, scale: 1.12 }, { yPercent: 0, scale: 1, ease: 'none', transformOrigin: '50% 100%',
    scrollTrigger: { trigger: '.about-photo', start: 'top bottom', end: 'bottom 60%', scrub: true } });

  /* ---------- Text ---------- */
  const splitWords = (el, wrap) => {
    const words = el.textContent.trim().split(/\s+/);
    el.textContent = '';
    return words.map((w, i) => {
      const s = document.createElement('span'); s.textContent = w;
      if (wrap) { const m = document.createElement('span'); m.className = 'mask'; m.append(s); el.append(m); } else el.append(s);
      if (i < words.length - 1) el.append(' ');
      return s;
    });
  };
  gsap.fromTo(splitWords($('#statement')), { opacity: .13 }, {
    opacity: 1, ease: 'none', duration: 1, stagger: .22,
    scrollTrigger: { trigger: '#statement', start: 'top 78%', end: 'bottom 50%', scrub: true }
  });
  $$('.big, .title').forEach(h => gsap.from(splitWords(h, true), {
    yPercent: 115, duration: 1.3, ease: 'expo.out', stagger: .08,
    scrollTrigger: { trigger: h, start: 'top 86%' }
  }));

  /* ---------- Skills: one cloud of points, four shapes ---------- */
  const cv = $('#points'), cx = cv.getContext('2d');
  const N = innerWidth < 900 ? 480 : 820;
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * .9;

  const layers = [4, 7, 7, 3], nodes = [];
  layers.forEach((n, l) => { for (let i = 0; i < n; i++) nodes.push({ l, x: -0.9 + l * .6, y: (i - (n - 1) / 2) * .27 }); });
  const edges = [];
  nodes.forEach(a => nodes.forEach(b => { if (b.l === a.l + 1) edges.push([a, b]); }));
  const bars = [.35, .55, .45, .75, .62, .95, 1.2], perRow = 5;
  const barTotal = bars.reduce((a, b) => a + b);

  const pts = [];
  bars.forEach((h, b) => {
    const count = b === bars.length - 1 ? N - pts.length : Math.round(N * h / barTotal);
    for (let k = 0; k < count; k++) {
      const row = Math.floor(k / perRow), rows = Math.ceil(count / perRow);
      pts.push({ bar: [-.9 + b * .28 + (k % perRow) * .042, .72 - row / rows * h * 1.2, 0], hot: b === bars.length - 1 });
    }
  });
  pts.forEach((p, i) => {
    const x = rnd() * 2 - 1;
    p.scatter = [x, -x * .55 + gauss() * .42, 0];
    const nd = nodes[i % nodes.length], a = rnd() * 6.283, r = Math.sqrt(rnd()) * .058;
    p.net = [nd.x + Math.cos(a) * r, nd.y + Math.sin(a) * r, 0];
    const y = 1 - 2 * (i + .5) / N, q = Math.sqrt(1 - y * y), f = i * 2.39996;
    p.globe = [Math.cos(f) * q * .86, y * .86, Math.sin(f) * q * .86];
    p.near = Math.hypot(p.globe[0] - .35, p.globe[1] + .3, p.globe[2] - .72) < .36;
    p.lag = rnd() * .35; p.ph = rnd() * 6.283;
  });

  let W = 0, H = 0, ox = 0, oy = 0, S = 0;
  const sizePoints = () => {
    const d = Math.min(devicePixelRatio || 1, 1.5);
    W = cv.clientWidth; H = cv.clientHeight; cv.width = W * d; cv.height = H * d; cx.setTransform(d, 0, 0, d, 0, 0);
    if (W < 900) { ox = W / 2; oy = H * .3; S = Math.min(W * .42, H * .22); }
    else { ox = W * .71; oy = H * .5; S = Math.min(W * .235, H * .4); }
  };
  sizePoints(); addEventListener('resize', sizePoints);

  const skill = { p: 0 };
  whileVisible($('.skills'), time => {
    const p = skill.p, i = Math.min(2, Math.floor(p)), f = p - i;
    const keys = ['scatter', 'net', 'globe', 'bar'], from = keys[i], to = keys[i + 1];
    const near = k => clamp(1 - Math.abs(p - k) * 2.4);
    cx.clearRect(0, 0, W, H);

    const trend = near(0);
    if (trend > 0) {
      cx.globalAlpha = trend; cx.strokeStyle = '#E0343C'; cx.lineWidth = 3; cx.beginPath();
      cx.moveTo(ox - S, oy + .55 * S); cx.lineTo(ox - S + 2 * S * trend, oy + .55 * S - 1.1 * S * trend); cx.stroke();
    }
    const net = near(1);
    if (net > 0) {
      cx.lineWidth = 1; cx.strokeStyle = '#EBD3B0'; cx.globalAlpha = net * .2; cx.beginPath();
      edges.forEach(([a, b]) => { cx.moveTo(ox + a.x * S, oy + a.y * S); cx.lineTo(ox + b.x * S, oy + b.y * S); });
      cx.stroke();
      cx.fillStyle = '#E0343C'; cx.globalAlpha = net;
      for (let k = 0; k < 16; k++) { // signals moving through the network
        const c = time * .7 + k * .37, [a, b] = edges[(k * 13 + Math.floor(c) * 29) % edges.length], g = c % 1;
        cx.beginPath(); cx.arc(ox + (a.x + (b.x - a.x) * g) * S, oy + (a.y + (b.y - a.y) * g) * S, 3, 0, 6.283); cx.fill();
      }
    }
    // The matched cluster on the globe stays in front, so it rocks instead of spinning round.
    const rot = Math.sin(time * .35) * .5, cr = Math.cos(rot), sr = Math.sin(rot);
    const place = (pt, k) => k === 'globe' ? [pt.globe[0] * cr + pt.globe[2] * sr, pt.globe[1], pt.globe[2] * cr - pt.globe[0] * sr] : pt[k];
    const globe = near(2), bar = near(3);
    for (const pt of pts) {
      const e = smooth(clamp((f - .15 - pt.lag * .5) / .5));
      const a = place(pt, from), b = place(pt, to), arc = Math.sin(e * Math.PI) * .16;
      const z = a[2] + (b[2] - a[2]) * e;
      const x = ox + (a[0] + (b[0] - a[0]) * e + Math.cos(pt.ph) * arc) * S + Math.sin(time + pt.ph) * 1.2;
      const y = oy + (a[1] + (b[1] - a[1]) * e + Math.sin(pt.ph) * arc) * S + Math.cos(time * .9 + pt.ph) * 1.2;
      const hot = (pt.near && globe > .25) || (pt.hot && bar > .25);
      cx.globalAlpha = clamp(.78 + z * .5, .16, 1);
      cx.fillStyle = hot ? '#E0343C' : '#EBD3B0';
      const r = (W < 900 ? 1.7 : 2.4) * (1 + z * .35) * (hot ? 1.4 : 1);
      cx.beginPath(); cx.arc(x, y, r, 0, 6.283); cx.fill();
    }
    cx.globalAlpha = 1;
  });

  const mobile = () => innerWidth < 900;
  const cards = $$('.skill');
  const setBar = gsap.quickSetter('.skills-progress i', 'scaleX');
  const setSkills = prog => {
    skill.p = clamp(prog * 3.3 - .15, 0, 3); setBar(prog);
    cards.forEach((c, i) => {
      const d = skill.p - i, o = clamp(1.9 - Math.abs(d) * 4.2);
      c.style.opacity = o;
      c.style.visibility = o ? 'visible' : 'hidden';
      c.style.transform = `translate3d(0, calc(${mobile() ? 0 : -50}% + ${-d * 150}px), 0)`;
    });
  };
  setSkills(0);
  ScrollTrigger.create({ trigger: '.skills', start: 'top top', end: 'bottom bottom', onUpdate: s => setSkills(s.progress), onRefresh: s => setSkills(s.progress) });

  /* ---------- Experience ---------- */
  const track = $('.track');
  gsap.timeline({ defaults: { ease: 'none', duration: 1 }, scrollTrigger: { trigger: '.jobs', start: 'top 60%', end: 'bottom 60%', scrub: true, invalidateOnRefresh: true } })
    .fromTo('.track-line', { scaleY: 0 }, { scaleY: 1 }, 0)
    .fromTo('.track-sun', { y: 0 }, { y: () => track.offsetHeight }, 0);
  $$('.job').forEach(j => gsap.fromTo(j.children, { opacity: .16, x: 36 }, {
    opacity: 1, x: 0, ease: 'none', stagger: .1,
    scrollTrigger: { trigger: j, start: 'top 88%', end: 'top 56%', scrub: true }
  }));

  /* ---------- Projects: vertical scroll drives a horizontal rail on wide screens ---------- */
  const section = $('#projects'), rail = $('#rail');
  ScrollTrigger.matchMedia({
    '(min-width: 900px) and (min-height: 600px)': () => {
      root.classList.add('wide');
      const dist = () => rail.scrollWidth - innerWidth;
      const fit = () => { section.style.height = dist() + innerHeight + 'px'; };
      fit(); ScrollTrigger.addEventListener('refreshInit', fit);
      const tw = gsap.to(rail, { x: () => -dist(), ease: 'none', scrollTrigger: { trigger: section, start: 'top top', end: 'bottom bottom', scrub: true, invalidateOnRefresh: true } });
      // Keyboard users: bring a focused project into view.
      const onFocus = e => {
        const card = e.target.closest('.project');
        $('.projects-stage').scrollLeft = 0;
        if (!card || !e.target.matches(':focus-visible') || e.target.id === 'moodInput' && card.getBoundingClientRect().left > 0 && card.getBoundingClientRect().right < innerWidth) return;
        goTo(section.offsetTop + clamp(card.offsetLeft - (innerWidth - card.offsetWidth) / 2, 0, dist()));
      };
      rail.addEventListener('focusin', onFocus);
      return () => {
        ScrollTrigger.removeEventListener('refreshInit', fit);
        rail.removeEventListener('focusin', onFocus);
        tw.kill(); // matchMedia has already reverted its ScrollTrigger
        root.classList.remove('wide'); section.style.height = ''; gsap.set(rail, { clearProps: 'transform' });
      };
    }
  });

  /* ---------- Contact ---------- */
  gsap.from('.contact-disc', { yPercent: 75, ease: 'none', scrollTrigger: { trigger: '.contact', start: 'top bottom', end: 'bottom bottom', scrub: true } });

  /* Buttons lean toward the pointer */
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) $$('.btn').forEach(b => {
    const x = gsap.quickTo(b, 'x', { duration: .5, ease: 'power3' }), y = gsap.quickTo(b, 'y', { duration: .5, ease: 'power3' });
    b.addEventListener('pointermove', e => { const r = b.getBoundingClientRect(); x((e.clientX - r.left - r.width / 2) * .18); y((e.clientY - r.top - r.height / 2) * .28); });
    b.addEventListener('pointerleave', () => { x(0); y(0); });
  });

  // Triggers were created out of page order, and the projects rail changes page height.
  ScrollTrigger.sort((a, b) => a.start - b.start);
  document.fonts.ready.then(() => ScrollTrigger.refresh());
  addEventListener('load', () => ScrollTrigger.refresh());
})();
