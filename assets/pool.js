// Pool background for the All Projects page (copy of the homepage pool, hero-independent).
const hero = document.querySelector(".hero");
  const canvas = document.querySelector(".pool-canvas");
  const panel = document.querySelector(".hero-panel");
  const labelLayer = document.querySelector(".pool-labels");
  const pause = document.querySelector(".pause-toggle");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const dark = matchMedia("(prefers-color-scheme: dark)");

  import("three").then(startPool).catch((error) => {
    console.error(error);
    canvas.hidden = true;
    labelLayer.hidden = true;
    pause.hidden = true;
  });

  function startPool(THREE) {
    if (!("IntersectionObserver" in window) || !("ResizeObserver" in window)) return;

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.transmissionResolutionScale = .5;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, .1, 65);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const environment = createEnvironment();
    scene.environment = environment.texture;
    const ambient = new THREE.HemisphereLight(0xf0fffa, 0x42675f, 2);
    const key = new THREE.DirectionalLight(0xfff7e5, 2);
    key.position.set(-4, 9, 3);
    scene.add(ambient, key);

    const poolWidth = 17;
    const poolLength = 12;
    const poolDepth = 1.65;
    const tile = .34;
    const rippleCount = 4;
    const floatCount = 3;
    const ripples = Array.from({ length: rippleCount }, () => new THREE.Vector4(0, 0, -10, 0));
    const rippleUniform = { value: ripples };
    const shadows = { value: Array.from({ length: floatCount }, () => new THREE.Vector3()) };
    const time = { value: 0 };
    const poolColor = { value: new THREE.Color() };
    const grout = { value: new THREE.Color() };
    const causticColor = { value: new THREE.Color() };
    const waterTint = { value: new THREE.Color() };
    const sheen = { value: new THREE.Color() };
    const deckColor = { value: new THREE.Color() };
    const daylight = { value: 1 };

    const tileShader = `
      uniform vec3 uPoolColor, uGrout, uCaustic;
      uniform vec3 uFloatShadows[${floatCount}];

      vec3 ceramic(vec2 meters) {
        vec2 grid = meters / ${tile};
        vec2 fraction = fract(grid);
        vec2 edge = min(fraction, 1.0 - fraction);
        vec2 aa = max(fwidth(grid) * .55, vec2(.001));
        vec2 inside = smoothstep(vec2(.037) - aa, vec2(.037) + aa, edge);
        vec2 cell = floor(grid);
        float variation = .93 + .07 * fract(sin(dot(mod(cell, 47.0), vec2(17.13, 9.37))) * 91.71);
        return mix(uGrout, uPoolColor * variation, inside.x * inside.y);
      }

      vec3 poolFloor(vec2 p) {
        vec2 q = p * 2.5;
        float a = sin(q.x + sin(q.y * 1.15 + uTime * .63) + uTime * .42);
        float b = sin(q.y * 1.4 + sin(q.x * .76 - uTime * .48));
        float c = sin(dot(q, vec2(.67, -.83)) - uTime * .34);
        float field = abs(a + b + .45 * c);
        float band = max(fwidth(field), .06);
        float light = (1.0 - smoothstep(.035, .18 + band, field)) / (1.0 + 2.0 * band);
        vec2 edge = vec2(${poolWidth.toFixed(1)}, ${poolLength.toFixed(1)}) * .5 - abs(p);
        float wallShade = mix(.68, 1.0, smoothstep(0.0, .9, min(edge.x, edge.y)));
        float objectShade = 1.0;
        for (int i = 0; i < ${floatCount}; i++) {
          vec3 shadow = uFloatShadows[i];
          vec2 delta = (p - shadow.xy) / shadow.z;
          objectShade *= 1.0 - .21 * (1.0 - smoothstep(0.0, 1.0, dot(delta, delta)));
        }
        return (ceramic(p) * .8 + uCaustic * light * .52) * wallShade * objectShade;
      }
    `;

    const heightShader = `
      uniform float uTime;
      uniform vec4 uRipples[${rippleCount}];
      float surfaceHeight(vec2 p) {
        float h = .045 * sin(p.x * 1.7 + p.y * .75 + uTime * 1.1)
                + .028 * sin(p.x * -.8 + p.y * 2.0 - uTime * .86);
        for (int i = 0; i < ${rippleCount}; i++) {
          vec4 r = uRipples[i];
          float age = uTime - r.z;
          if (r.w > 0.0 && age >= 0.0 && age < 3.2) {
            float front = length(p - r.xy) - age * 2.2;
            h += r.w * sin(9.0 * front) * exp(-abs(front) * 2.7)
                 * (1.0 - smoothstep(0.0, 3.2, age));
          }
        }
        return h;
      }
    `;

    const worldVertex = `
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = uv;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `;

    function basinPanel(width, height, x, y, z, rotateX, rotateY, floor, shade) {
      const material = new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: {
          uTime: time, uRipples: rippleUniform, uPoolColor: poolColor, uGrout: grout,
          uCaustic: causticColor, uFloatShadows: shadows, uSheen: sheen,
          uDaylight: daylight, uDepth: { value: poolDepth },
          uSize: { value: new THREE.Vector2(width, height) }, uShade: { value: shade }
        },
        vertexShader: worldVertex,
        fragmentShader: `
          ${floor ? "uniform float uTime;" : heightShader}
          ${tileShader}
          uniform vec2 uSize;
          uniform vec3 uSheen;
          uniform float uShade, uDepth, uDaylight;
          varying vec2 vUv;
          varying vec3 vWorld;
          void main() {
            ${floor ? "vec3 color = poolFloor(vWorld.xz);" : `
              float foot = mix(.65, 1.0, smoothstep(0.0, .65, vWorld.y + uDepth));
              float distanceToWater = abs(vWorld.y - surfaceHeight(vWorld.xz) - .025);
              float aa = max(.008, fwidth(vWorld.y));
              float waterline = 1.0 - smoothstep(.025, .075 + aa, distanceToWater);
              vec3 color = ceramic(vUv * uSize) * uShade * foot;
              color += uSheen * waterline * mix(.16, .29, uDaylight);
            `}
            gl_FragColor = vec4(color, 1.0);
            #include <colorspace_fragment>
          }
        `
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
      mesh.position.set(x, y, z);
      mesh.rotation.set(rotateX, rotateY, 0);
      scene.add(mesh);
    }

    basinPanel(poolWidth, poolLength, 0, -poolDepth, 0, -Math.PI / 2, 0, true, 1);
    const wallHeight = poolDepth + .32;
    const wallY = .32 - wallHeight / 2;
    basinPanel(poolWidth, wallHeight, 0, wallY, -poolLength / 2, 0, 0, false, .71);
    basinPanel(poolWidth, wallHeight, 0, wallY, poolLength / 2, 0, Math.PI, false, .76);
    basinPanel(poolLength, wallHeight, -poolWidth / 2, wallY, 0, 0, Math.PI / 2, false, .66);
    basinPanel(poolLength, wallHeight, poolWidth / 2, wallY, 0, 0, -Math.PI / 2, false, .64);

    const deckMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uDeck: deckColor,
        uBounds: { value: new THREE.Vector2(poolWidth / 2, poolLength / 2) }
      },
      vertexShader: worldVertex,
      fragmentShader: `
        uniform vec3 uDeck;
        uniform vec2 uBounds;
        varying vec3 vWorld;
        void main() {
          vec2 p = vWorld.xz;
          vec2 grid = p / vec2(1.35, .9);
          grid.x += .5 * mod(floor(grid.y), 2.0);
          vec2 fraction = fract(grid);
          vec2 edge = min(fraction, 1.0 - fraction);
          vec2 aa = max(fwidth(p / vec2(1.35, .9)), vec2(.002));
          vec2 face = smoothstep(vec2(.012), vec2(.012) + aa, edge);
          vec2 cell = floor(grid);
          float tone = fract(sin(dot(cell, vec2(23.7, 57.1))) * 73.31);
          float grain = sin(dot(p, vec2(33.0, 21.0))) * sin(dot(p, vec2(-19.0, 27.0)));
          grain *= 1.0 - smoothstep(.015, .06, max(fwidth(p.x), fwidth(p.y)));
          if (all(lessThan(abs(p), uBounds))) discard;
          vec3 color = uDeck * mix(.83, .95 + tone * .085 + grain * .019, face.x * face.y);
          gl_FragColor = vec4(color, 1.0);
          #include <colorspace_fragment>
        }
      `
    });
    const deck = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), deckMaterial);
    deck.rotation.x = -Math.PI / 2;
    deck.position.y = .19;
    scene.add(deck);

    const rim = new THREE.MeshStandardMaterial({ roughness: .82 });
    const rimBand = new THREE.MeshStandardMaterial({ roughness: .9 });
    function coping(width, length, x, z) {
      const base = new THREE.Mesh(new THREE.BoxGeometry(width, .18, length), rimBand);
      base.position.set(x, .24, z);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(width - .035, .06, length - .035), rim);
      cap.position.set(x, .36, z);
      scene.add(base, cap);
    }
    coping(poolWidth + 1.44, .76, 0, -poolLength / 2 - .34);
    coping(poolWidth + 1.44, .76, 0, poolLength / 2 + .34);
    coping(.76, poolLength - .08, -poolWidth / 2 - .34, 0);
    coping(.76, poolLength - .08, poolWidth / 2 + .34, 0);

    const surface = new THREE.PlaneGeometry(poolWidth, poolLength, 170, 120);
    surface.rotateX(-Math.PI / 2);
    const water = new THREE.Mesh(surface, new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: time, uRipples: rippleUniform, uPoolColor: poolColor, uGrout: grout,
        uCaustic: causticColor, uFloatShadows: shadows, uWaterTint: waterTint, uSheen: sheen,
        uDaylight: daylight, uBounds: { value: new THREE.Vector2(poolWidth / 2, poolLength / 2) },
        uPoolDepth: { value: poolDepth }
      },
      vertexShader: `
        ${heightShader}
        varying vec3 vWorld;
        void main() {
          vec3 p = position;
          p.y = surfaceHeight(p.xz);
          vec4 world = modelMatrix * vec4(p, 1.0);
          vWorld = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: `
        ${heightShader}
        ${tileShader}
        uniform vec3 uWaterTint, uSheen;
        uniform vec2 uBounds;
        uniform float uPoolDepth, uDaylight;
        varying vec3 vWorld;
        void main() {
          vec3 view = normalize(cameraPosition - vWorld);
          const float e = .03;
          vec3 normal = normalize(vec3(
            surfaceHeight(vWorld.xz - vec2(e, 0.0)) - surfaceHeight(vWorld.xz + vec2(e, 0.0)),
            2.0 * e,
            surfaceHeight(vWorld.xz - vec2(0.0, e)) - surfaceHeight(vWorld.xz + vec2(0.0, e))));
          vec3 through = refract(-view, normal, .752);
          vec2 bottom = vWorld.xz + through.xz * ((vWorld.y + uPoolDepth) / max(.3, -through.y));
          vec2 margin = uBounds - abs(bottom);
          float inBasin = smoothstep(.06, .65, min(margin.x, margin.y));
          vec3 bed = poolFloor(clamp(bottom, -uBounds, uBounds));
          float fresnel = .025 + .75 * pow(1.0 - clamp(dot(normal, view), 0.0, 1.0), 4.0);
          vec3 softbox = normalize(vec3(-.47, .88, -.28));
          float specular = pow(max(0.0, dot(reflect(-softbox, normal), view)), 36.0);
          vec3 color = mix(bed, uWaterTint, .28 + fresnel * .4);
          color = mix(uWaterTint, color, inBasin)
                + uSheen * (specular * mix(.41, .51, uDaylight) + fresnel * .25);
          gl_FragColor = vec4(color, mix(.28, .91, inBasin));
          #include <colorspace_fragment>
        }
      `
    }));
    scene.add(water);

    function floatObject(geometry, options, hash, lift, pitch, roll, labelHeight, shadowRadius) {
      const material = new THREE.MeshPhysicalMaterial({
        metalness: 0, transmission: .84, roughness: .18, thickness: .55,
        clearcoat: .8, clearcoatRoughness: .15, ior: 1.46, ...options
      });
      const mesh = new THREE.Mesh(geometry, material);
      scene.add(mesh);
      return {
        mesh, hash, lift, pitch, roll, labelHeight, shadowRadius,
        label: labelLayer.querySelector(`a[href="${hash}"]`),
        x: 0, z: 0, emphasis: 0, highlighted: false, labelWidth: 0, labelBoxHeight: 0
      };
    }

    const floats = [
      floatObject(new THREE.TorusGeometry(.82, .19, 20, 64),
        { color: 0xecfffa, roughness: .07 }, "#work", .12, -1.4, .12, .75, 1.2),
      floatObject(new THREE.CapsuleGeometry(.29, .9, 10, 24),
        { color: 0xddf2e7, roughness: .34, transmission: .75 }, "#about", .18, 0, 1.15, .75, .83),
      floatObject(new THREE.BoxGeometry(.67, .67, .67),
        { color: 0xb9e8e2, roughness: .16 }, "#contact", .23, .17, -.24, .68, .68)
    ];
    const clickableMeshes = floats.map((item) => item.mesh);
    const rayHits = [];

    let frame = 0;
    let previous = null;
    let elapsed = 0;
    let visible = false;
    let paused = false;
    let failed = false;
    let ready = false;
    let sizeDirty = true;
    let cameraDirty = true;
    let width = 1;
    let height = 1;
    let heroTop = 0;
    let panelTop = 0;
    let panelRight = 0;
    let rippleIndex = 0;
    let lastRipple = -Infinity;
    let meshHover = null;
    let labelHover = null;
    let labelFocus = null;

    const ray = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const hit = new THREE.Vector3();
    const waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const placementPlane = waterPlane.clone();
    const target = new THREE.Vector3();
    const projected = new THREE.Vector3();

    function createEnvironment() {
      const studio = new THREE.Scene();
      studio.background = new THREE.Color(0x557471);
      function panel(w, h, color, intensity, x, y, z) {
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
          new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }));
        mesh.position.set(x, y, z);
        mesh.lookAt(0, 0, 0);
        studio.add(mesh);
      }
      panel(7, 3, 0xffffff, 2.1, -3, 5, -3);
      panel(2, 6, 0xc5eee3, 1.35, 5, 1, 3);
      const map = pmrem.fromScene(studio, .05);
      studio.children.forEach((mesh) => { mesh.geometry.dispose(); mesh.material.dispose(); });
      pmrem.dispose();
      return map;
    }

    function applyTheme() {
      const night = dark.matches;
      scene.background = new THREE.Color(night ? 0x102e35 : 0xa6cdca);
      scene.environmentIntensity = night ? .57 : 1;
      ambient.intensity = night ? .9 : 2;
      key.intensity = night ? .8 : 2;
      key.color.setHex(night ? 0x9ad9fc : 0xfff7e5);
      daylight.value = night ? 0 : 1;
      rim.color.setHex(night ? 0x324e50 : 0xd6e6df);
      rimBand.color.setHex(night ? 0x243f43 : 0xb4c9c2);
      deckColor.value.setHex(night ? 0x243d40 : 0xc3d0c7);
      poolColor.value.setHex(night ? 0x50747a : 0xc3e1dc);
      grout.value.setHex(night ? 0x243f45 : 0x93b5b0);
      causticColor.value.setHex(night ? 0x7dbfd0 : 0xf6fff3);
      waterTint.value.setHex(night ? 0x1d515d : 0x75b8b2);
      sheen.value.setHex(night ? 0xabd9f1 : 0xf5fffa);
    }

    function measureLabels() {
      for (const item of floats) {
        item.labelWidth = item.label.offsetWidth;
        item.labelBoxHeight = item.label.offsetHeight;
      }
    }

    function measure() {
      const rect = hero.getBoundingClientRect();
      const panelRect = panel.getBoundingClientRect();
      heroTop = rect.top + scrollY;
      panelTop = panelRect.top - rect.top;
      panelRight = panelRect.right - rect.left;
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      if (ready) measureLabels();
      sizeDirty = false;
      cameraDirty = true;
    }

    function placeFloats(phone) {
      const useUpperWater = phone || width - panelRight < 300;
      const rightStart = Math.max(panelRight + 86, width * .56);
      const rightSpan = Math.max(0, width - 100 - rightStart);
      const upperHeight = Math.min(panelTop, height * .55);
      const slots = useUpperWater
        ? [[width * .25, upperHeight * .43], [width * .74, upperHeight * .43], [width * .53, upperHeight * .78]]
        : [[rightStart, height * .38], [rightStart + rightSpan * .57, height * .49],
           [rightStart + rightSpan * .92, height * .66]];

      floats.forEach((item, index) => {
        const [x, y] = slots[index];
        pointer.set(2 * x / width - 1, 1 - 2 * y / height);
        ray.setFromCamera(pointer, camera);
        placementPlane.constant = -item.lift;
        if (!ray.ray.intersectPlane(placementPlane, hit)) return;
        item.x = THREE.MathUtils.clamp(hit.x, 1.1 - poolWidth / 2, poolWidth / 2 - 1.1);
        item.z = THREE.MathUtils.clamp(hit.z, 1.1 - poolLength / 2, poolLength / 2 - 1.1);
      });
    }

    function poseCamera() {
      // All-projects page: camera hangs over the water so the pool fills the screen,
      // and glides along the pool as the visitor scrolls through the projects.
      const phone = width <= 720;
      const max = document.documentElement.scrollHeight - innerHeight;
      const progress = reduced.matches || max <= 0 ? .5 : THREE.MathUtils.clamp(scrollY / max, 0, 1);
      const glide = (progress - .5) * (phone ? 6.4 : 4.4);
      const lift = phone ? 7.2 : 7.6;
      camera.position.set(.6, lift, glide + 1.9);
      target.set(0, -1.2, glide - .2);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      placeFloats(phone);
      cameraDirty = false;
    }

    function sampleWater(x, z) {
      let lift = .045 * Math.sin(x * 1.7 + z * .75 + elapsed * 1.1)
        + .028 * Math.sin(x * -.8 + z * 2 - elapsed * .86);
      let pushX = 0;
      let pushZ = 0;
      for (const ripple of ripples) {
        const age = elapsed - ripple.z;
        if (!ripple.w || age < 0 || age >= 3.2) continue;
        const dx = x - ripple.x;
        const dz = z - ripple.y;
        const distance = Math.hypot(dx, dz);
        const front = distance - age * 2.2;
        const envelope = ripple.w * Math.exp(-Math.abs(front) * 2.7)
          * (1 - THREE.MathUtils.smoothstep(age, 0, 3.2));
        lift += Math.sin(9 * front) * envelope;
        const push = 1.3 * Math.cos(9 * front) * envelope / Math.max(.15, distance);
        pushX += dx * push;
        pushZ += dz * push;
      }
      return { lift, pushX, pushZ };
    }

    function positionLabels() {
      const inset = 8;
      const desktopWater = width > 720 && width - panelRight >= 300;
      for (const item of floats) {
        projected.copy(item.mesh.position);
        projected.y += item.labelHeight * item.mesh.scale.y;
        projected.project(camera);
        const left = desktopWater ? panelRight + inset : inset;
        const bottom = desktopWater ? height - inset : Math.min(height - inset, panelTop - inset);
        const x = THREE.MathUtils.clamp((projected.x + 1) * width / 2 - item.labelWidth / 2,
          left, Math.max(left, width - item.labelWidth - inset));
        const y = THREE.MathUtils.clamp((1 - projected.y) * height / 2 - item.labelBoxHeight - 3,
          inset, Math.max(inset, bottom - item.labelBoxHeight));
        item.label.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
      }
    }

    function draw(step) {
      if (sizeDirty) measure();
      if (cameraDirty) poseCamera();
      time.value = elapsed;
      const motion = !reduced.matches;
      const approach = motion && !paused ? 1 - Math.exp(-14 * step) : 1;

      floats.forEach((item, index) => {
        const { mesh, x, z, lift, pitch, roll } = item;
        const phase = elapsed * (.68 + index * .09) + index * 1.4;
        const waterline = sampleWater(x, z);
        item.emphasis = THREE.MathUtils.lerp(item.emphasis, Number(item.highlighted), approach);
        const driftX = motion && !paused ? waterline.pushX : 0;
        const driftZ = motion && !paused ? waterline.pushZ : 0;
        mesh.position.set(x + driftX, lift + waterline.lift + .055 * Math.sin(phase) + .18 * item.emphasis, z + driftZ);
        mesh.rotation.set(pitch + .058 * Math.sin(phase), .35 * index + elapsed * .19, roll + .06 * Math.cos(phase));
        mesh.scale.setScalar(1 + .08 * item.emphasis);
        shadows.value[index].set(mesh.position.x, mesh.position.z, item.shadowRadius * mesh.scale.x);
      });

      renderer.render(scene, camera);
      if (failed) return;
      if (!ready) {
        ready = true;
        canvas.hidden = false;
        labelLayer.hidden = false;
        measureLabels();
        syncControl();
      }
      positionLabels();
    }

    function syncControl() {
      pause.hidden = failed || !ready || reduced.matches;
      pause.setAttribute("aria-pressed", String(paused));
      pause.setAttribute("aria-label", paused ? "Play pool animation" : "Pause pool animation");
    }

    function running() {
      return visible && !document.hidden && !paused && !reduced.matches && !failed;
    }

    function stop() {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      previous = null;
    }

    function fail() {
      failed = true;
      stop();
      hero.classList.remove("is-over-float");
      canvas.hidden = true;
      labelLayer.hidden = true;
      syncControl();
    }

    function renderSafely(step = 0) {
      try { draw(step); } catch (error) { console.error(error); fail(); }
    }

    function tick(now) {
      frame = 0;
      if (!running()) return;
      const step = previous === null ? 0 : Math.min((now - previous) / 1000, .05);
      elapsed += step;
      previous = now;
      renderSafely(step);
      if (running() && !frame) frame = requestAnimationFrame(tick);
    }

    function reconcile(refreshStill = false) {
      if (running()) {
        if (!frame) frame = requestAnimationFrame(tick);
        return;
      }
      stop();
      if (refreshStill && visible && !failed && !document.hidden) renderSafely();
    }

    function syncHighlights() {
      hero.classList.toggle("is-over-float", Boolean(meshHover));
      let changed = false;
      for (const item of floats) {
        const highlighted = item === meshHover || item === labelHover || item === labelFocus;
        if (item.highlighted === highlighted) continue;
        item.highlighted = highlighted;
        item.label.classList.toggle("is-highlighted", highlighted);
        changed = true;
      }
      if (changed) reconcile(true);
    }

    function aimRay(event) {
      const rect = hero.getBoundingClientRect();
      pointer.set(2 * (event.clientX - rect.left) / rect.width - 1, 1 - 2 * (event.clientY - rect.top) / rect.height);
      ray.setFromCamera(pointer, camera);
    }

    function pickFloat() {
      rayHits.length = 0;
      ray.intersectObjects(clickableMeshes, false, rayHits);
      return rayHits.length ? floats.find((item) => item.mesh === rayHits[0].object) : null;
    }

    function addRipple(x, z, strength) {
      if (!ready || failed || (!running() && strength < .1)) return;
      if (strength < .1 && elapsed - lastRipple < .19) return;
      if (Math.abs(x) >= poolWidth / 2 || Math.abs(z) >= poolLength / 2) return;
      const ripple = ripples[rippleIndex];
      if (!running()) {
        // Show a single still of the ripple without restarting the animation.
        const previousRipple = ripple.clone();
        ripple.set(x, z, elapsed, strength);
        reconcile(true);
        ripple.copy(previousRipple);
        return;
      }
      ripple.set(x, z, elapsed, strength);
      rippleIndex = (rippleIndex + 1) % rippleCount;
      lastRipple = elapsed;
    }

    function rippleAtPointer(strength) {
      if (ray.ray.intersectPlane(waterPlane, hit)) addRipple(hit.x, hit.z, strength);
    }

    function navigate(item) {
      const section = document.getElementById(item.hash.slice(1));
      if (!section) return;
      addRipple(item.mesh.position.x, item.mesh.position.z, .15);
      if (location.hash !== item.hash) history.pushState(history.state, "", item.hash);
      const heading = document.getElementById(section.getAttribute("aria-labelledby"));
      if (heading) {
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }
      section.scrollIntoView({ behavior: reduced.matches ? "auto" : "smooth" });
    }

    renderer.debug.onShaderError = fail;
    canvas.addEventListener("webglcontextlost", fail);
    pause.addEventListener("click", () => {
      paused = !paused;
      syncControl();
      reconcile();
    });

    for (const item of floats) {
      item.label.addEventListener("pointerenter", (event) => {
        if (event.pointerType === "touch") return;
        meshHover = null;
        labelHover = item;
        syncHighlights();
      });
      item.label.addEventListener("pointerleave", () => {
        if (labelHover === item) labelHover = null;
        syncHighlights();
      });
      item.label.addEventListener("focus", () => {
        labelFocus = item;
        syncHighlights();
      });
      item.label.addEventListener("blur", () => {
        if (labelFocus === item) labelFocus = null;
        syncHighlights();
      });
      item.label.addEventListener("click", (event) => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        navigate(item);
      });
    }

    hero.addEventListener("pointermove", (event) => {
      if (!ready || failed || event.pointerType === "touch") return;
      if (event.target.closest(".hero-panel, .pause-toggle, .pool-label")) {
        meshHover = null;
      } else {
        aimRay(event);
        meshHover = pickFloat();
        if (!meshHover) rippleAtPointer(.065);
      }
      syncHighlights();
    }, { passive: true });
    hero.addEventListener("pointerleave", () => {
      meshHover = null;
      labelHover = null;
      syncHighlights();
    });
    hero.addEventListener("click", (event) => {
      if (!ready || failed || event.defaultPrevented || event.button !== 0
        || event.target.closest(".hero-panel, .pause-toggle, .pool-label")) return;
      aimRay(event);
      const item = pickFloat();
      if (item) navigate(item);
      else rippleAtPointer(.15);
    });

    addEventListener("scroll", () => { cameraDirty = true; }, { passive: true });
    const resize = () => { sizeDirty = true; reconcile(true); };
    addEventListener("resize", resize, { passive: true });
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(hero);
    resizeObserver.observe(panel);
    document.fonts?.ready.then(resize);
    document.addEventListener("visibilitychange", () => reconcile(true));
    dark.addEventListener("change", () => { applyTheme(); reconcile(true); });
    reduced.addEventListener("change", () => {
      if (reduced.matches) {
        elapsed = 0;
        lastRipple = -Infinity;
        ripples.forEach((ripple) => { ripple.w = 0; });
      }
      cameraDirty = true;
      syncControl();
      reconcile(true);
    });
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio > 0;
      reconcile(true);
    }).observe(hero);
    applyTheme();
  }
