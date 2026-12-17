import * as THREE from "three";

export interface TownTextureAtlas {
  brickMap: THREE.CanvasTexture;
  brickBump: THREE.CanvasTexture;
  stuccoMap: THREE.CanvasTexture;
  stuccoBump: THREE.CanvasTexture;
  roofTileMap: THREE.CanvasTexture;
  roofTileBump: THREE.CanvasTexture;
  asphaltMap: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  sidewalkMap: THREE.CanvasTexture;
  sidewalkBump: THREE.CanvasTexture;
  grassMap: THREE.CanvasTexture;
  grassBump: THREE.CanvasTexture;
  outskirtsGrassMap: THREE.CanvasTexture;
  outskirtsGrassBump: THREE.CanvasTexture;
  foliageLushMap: THREE.CanvasTexture;
  foliageOliveMap: THREE.CanvasTexture;
  foliageGoldMap: THREE.CanvasTexture;
  foliageDeepMap: THREE.CanvasTexture;
  foliageAutumnMap: THREE.CanvasTexture;
  foliageOrnamentalMap: THREE.CanvasTexture;
  foliageBump: THREE.CanvasTexture;
  barkMap: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  woodMap: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  windowMap: THREE.CanvasTexture;
  solarMap: THREE.CanvasTexture;
  waterMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeRng(seed: number): () => number {
  let s = (Math.abs(seed) % 2147483646) + 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function buildCanvasTex(
  size: number,
  rx: number,
  ry: number,
  isColor: boolean,
  draw: (ctx: CanvasRenderingContext2D, size: number, rand: () => number) => void,
  seed: number
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const rand = makeRng(seed);
  if (ctx) {
    draw(ctx, size, rand);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

export function createTownTextureAtlas(): TownTextureAtlas {
  const all: THREE.CanvasTexture[] = [];
  const reg = (t: THREE.CanvasTexture) => {
    all.push(t);
    return t;
  };

  // 1. Weathered Brick + Bump
  const brickSeed = 104729;
  const brickMap = reg(
    buildCanvasTex(
      512,
      2,
      2,
      true,
      (ctx, s, rand) => {
        ctx.fillStyle = "#B59C84"; // warm mortar
        ctx.fillRect(0, 0, s, s);
        const rows = 12;
        const cols = 6;
        const bh = s / rows;
        const bw = s / cols;
        const palette = ["#C86D4B", "#B85939", "#D47B58", "#A84E32", "#C26544"];
        for (let r = 0; r < rows; r++) {
          const stagger = (r % 2) * (bw * 0.5);
          for (let c = -1; c <= cols; c++) {
            ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
            ctx.fillRect(c * bw + stagger + 2.5, r * bh + 2.5, bw - 5, bh - 5);
            // subtle surface speckle
            ctx.fillStyle = rand() > 0.5 ? "rgba(255,240,220,0.08)" : "rgba(45,20,10,0.10)";
            ctx.fillRect(c * bw + stagger + 4, r * bh + 4, (bw - 8) * 0.6, (bh - 8) * 0.45);
          }
        }
      },
      brickSeed
    )
  );

  const brickBump = reg(
    buildCanvasTex(
      512,
      2,
      2,
      false,
      (ctx, s, rand) => {
        ctx.fillStyle = "#484848"; // recessed mortar
        ctx.fillRect(0, 0, s, s);
        const rows = 12;
        const cols = 6;
        const bh = s / rows;
        const bw = s / cols;
        for (let r = 0; r < rows; r++) {
          const stagger = (r % 2) * (bw * 0.5);
          for (let c = -1; c <= cols; c++) {
            const v = 165 + Math.floor(rand() * 55);
            ctx.fillStyle = `rgb(${v},${v},${v})`;
            ctx.fillRect(c * bw + stagger + 2.5, r * bh + 2.5, bw - 5, bh - 5);
          }
        }
      },
      brickSeed
    )
  );

  // 2. Sun-Baked Stucco / Plaster + Bump
  const stuccoSeed = 224737;
  const stuccoMap = reg(
    buildCanvasTex(
      512,
      2,
      2,
      true,
      (ctx, s, rand) => {
        ctx.fillStyle = "#E8DEC8";
        ctx.fillRect(0, 0, s, s);
        for (let i = 0; i < 1800; i++) {
          const x = rand() * s;
          const y = rand() * s;
          const w = 4 + rand() * 14;
          const h = 3 + rand() * 10;
          ctx.fillStyle = rand() > 0.5 ? "rgba(255,250,238,0.14)" : "rgba(155,134,102,0.12)";
          ctx.fillRect(x, y, w, h);
        }
      },
      stuccoSeed
    )
  );

  const stuccoBump = reg(
    buildCanvasTex(
      512,
      2,
      2,
      false,
      (ctx, s, rand) => {
        ctx.fillStyle = "#808080";
        ctx.fillRect(0, 0, s, s);
        for (let i = 0; i < 2200; i++) {
          const v = 100 + Math.floor(rand() * 65);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(rand() * s, rand() * s, 3 + rand() * 7, 3 + rand() * 7);
        }
      },
      stuccoSeed
    )
  );

  // 3. Terracotta Roof Shingles + Bump
  const roofSeed = 350377;
  const roofTileMap = reg(
    buildCanvasTex(
      512,
      3,
      3,
      true,
      (ctx, s, rand) => {
        ctx.fillStyle = "#A94A2E";
        ctx.fillRect(0, 0, s, s);
        const rows = 14;
        const cols = 10;
        const rh = s / rows;
        const cw = s / cols;
        const tones = ["#BA5638", "#C86242", "#9D4227", "#B15033"];
        for (let r = 0; r < rows; r++) {
          const shift = (r % 2) * (cw * 0.5);
          for (let c = -1; c <= cols; c++) {
            ctx.fillStyle = tones[Math.floor(rand() * tones.length)];
            ctx.fillRect(c * cw + shift + 1.5, r * rh + 1.5, cw - 3, rh - 3);
            ctx.fillStyle = "rgba(40,15,8,0.22)";
            ctx.fillRect(c * cw + shift + 1.5, r * rh + rh - 3.5, cw - 3, 2);
          }
        }
      },
      roofSeed
    )
  );

  const roofTileBump = reg(
    buildCanvasTex(
      512,
      3,
      3,
      false,
      (ctx, s, rand) => {
        ctx.fillStyle = "#505050";
        ctx.fillRect(0, 0, s, s);
        const rows = 14;
        const cols = 10;
        const rh = s / rows;
        const cw = s / cols;
        for (let r = 0; r < rows; r++) {
          const shift = (r % 2) * (cw * 0.5);
          for (let c = -1; c <= cols; c++) {
            const v = 145 + Math.floor(rand() * 75);
            ctx.fillStyle = `rgb(${v},${v},${v})`;
            ctx.fillRect(c * cw + shift + 2, r * rh + 2, cw - 4, rh - 5);
          }
        }
      },
      roofSeed
    )
  );

  // 4. Rich Urban Asphalt + Bump
  const roadSeed = 479909;
  const asphaltMap = reg(
    buildCanvasTex(
      512,
      8,
      2,
      true,
      (ctx, s, rand) => {
        ctx.fillStyle = "#414750";
        ctx.fillRect(0, 0, s, s);
        for (let i = 0; i < 4200; i++) {
          const v = 42 + Math.floor(rand() * 44);
          ctx.fillStyle = `rgba(${v},${v + 2},${v + 5},0.3)`;
          ctx.fillRect(rand() * s, rand() * s, 1.5 + rand() * 2.5, 1.5 + rand() * 2.5);
        }
      },
      roadSeed
    )
  );

  const asphaltBump = reg(
    buildCanvasTex(
      512,
      8,
      2,
      false,
      (ctx, s, rand) => {
        ctx.fillStyle = "#787878";
        ctx.fillRect(0, 0, s, s);
        for (let i = 0; i < 3400; i++) {
          const v = 80 + Math.floor(rand() * 110);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(rand() * s, rand() * s, 2, 2);
        }
      },
      roadSeed
    )
  );

  // 5. Sidewalk / Plaza Stone + Bump
  const stoneSeed = 611953;
  const sidewalkMap = reg(
    buildCanvasTex(
      512,
      4,
      4,
      true,
      (ctx, s, rand) => {
        ctx.fillStyle = "#D4CCB9";
        ctx.fillRect(0, 0, s, s);
        const step = s / 4;
        for (let r = 0; r < 4; r++) {
          for (let c = 0; c < 4; c++) {
            const shade = rand() > 0.5 ? "rgba(255,252,244,0.12)" : "rgba(115,105,90,0.08)";
            ctx.fillStyle = shade;
            ctx.fillRect(c * step + 3, r * step + 3, step - 6, step - 6);
          }
        }
        ctx.strokeStyle = "rgba(105,96,84,0.42)";
        ctx.lineWidth = 3;
        for (let i = 0; i <= 4; i++) {
          ctx.beginPath();
          ctx.moveTo(i * step, 0);
          ctx.lineTo(i * step, s);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, i * step);
          ctx.lineTo(s, i * step);
          ctx.stroke();
        }
        for (let i = 0; i < 1200; i++) {
          ctx.fillStyle = rand() > 0.5 ? "rgba(255,250,240,0.12)" : "rgba(120,110,95,0.1)";
          ctx.fillRect(rand() * s, rand() * s, 2 + rand() * 4, 2 + rand() * 4);
        }
      },
      stoneSeed
    )
  );

  const sidewalkBump = reg(
    buildCanvasTex(
      512,
      4,
      4,
      false,
      (ctx, s, rand) => {
        ctx.fillStyle = "#888888";
        ctx.fillRect(0, 0, s, s);
        for (let i = 0; i < 1800; i++) {
          const v = 95 + Math.floor(rand() * 70);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(rand() * s, rand() * s, 2 + rand() * 4, 2 + rand() * 4);
        }
      },
      stoneSeed
    )
  );

  // 6. Meadow / Park Grass + Soil Variation + Bump (parcel scale + high-repeat outskirts)
  const grassSeed = 746773;
  const drawGrassColor = (ctx: CanvasRenderingContext2D, s: number, rand: () => number) => {
    ctx.fillStyle = "#527834";
    ctx.fillRect(0, 0, s, s);

    // Organic soil / mossy earth patches wrapped seamlessly across edges
    const earthPatches = ["#4A632C", "#5E6B38", "#657B3A", "#3F5E26", "#749243"];
    for (let i = 0; i < 420; i++) {
      const cx = rand() * s;
      const cy = rand() * s;
      const rx = 8 + rand() * 24;
      const ry = 7 + rand() * 20;
      const ang = rand() * Math.PI;
      ctx.fillStyle = earthPatches[Math.floor(rand() * earthPatches.length)];
      ctx.globalAlpha = 0.22 + rand() * 0.22;
      for (const ox of [-s, 0, s]) {
        for (const oy of [-s, 0, s]) {
          if (cx + ox < -rx * 2 || cx + ox > s + rx * 2 || cy + oy < -ry * 2 || cy + oy > s + ry * 2) continue;
          ctx.beginPath();
          ctx.ellipse(cx + ox, cy + oy, rx, ry, ang, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Fine directional grass & clover tufts for grounded close-up depth
    const bladeShades = ["#3C5C24", "#4E782F", "#628E3B", "#739F46", "#81AB50", "#5B6D36"];
    ctx.lineCap = "round";
    for (let i = 0; i < 4200; i++) {
      const x = rand() * s;
      const y = rand() * s;
      const len = 3 + rand() * 7;
      const lean = (rand() - 0.5) * 4;
      ctx.strokeStyle = bladeShades[Math.floor(rand() * bladeShades.length)];
      ctx.globalAlpha = 0.42 + rand() * 0.36;
      ctx.lineWidth = 0.9 + rand() * 1.1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + lean, y - len);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };

  const drawGrassBump = (ctx: CanvasRenderingContext2D, s: number, rand: () => number) => {
    ctx.fillStyle = "#6E6E6E";
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 3800; i++) {
      const v = 78 + Math.floor(rand() * 130);
      ctx.strokeStyle = `rgb(${v},${v},${v})`;
      ctx.lineWidth = 1.2 + rand() * 1.2;
      const x = rand() * s;
      const y = rand() * s;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rand() - 0.5) * 3, y - (4 + rand() * 6));
      ctx.stroke();
    }
  };

  const grassMap = reg(buildCanvasTex(512, 4, 4, true, drawGrassColor, grassSeed));
  const grassBump = reg(buildCanvasTex(512, 4, 4, false, drawGrassBump, grassSeed));
  const outskirtsGrassMap = reg(buildCanvasTex(512, 64, 64, true, drawGrassColor, grassSeed + 19));
  const outskirtsGrassBump = reg(buildCanvasTex(512, 64, 64, false, drawGrassBump, grassSeed + 19));

  // 7. Layered foliage palettes + crisp leaf micro-detail & deep interior shadow pockets.
  const makeCanopyMap = (
    seed: number,
    base: string,
    clusterShades: string[],
    leafShades: string[],
    highlight: string
  ) =>
    reg(
      buildCanvasTex(
        512,
        1,
        1,
        true,
        (ctx, s, rand) => {
          ctx.fillStyle = base;
          ctx.fillRect(0, 0, s, s);

          // Deep shadow pockets & mid-tone leaf massing
          for (let i = 0; i < 280; i++) {
            const radius = 10 + rand() * 28;
            ctx.globalAlpha = 0.22 + rand() * 0.2;
            ctx.fillStyle = clusterShades[Math.floor(rand() * clusterShades.length)];
            ctx.beginPath();
            ctx.ellipse(rand() * s, rand() * s, radius * 1.35, radius, rand() * Math.PI, 0, Math.PI * 2);
            ctx.fill();
          }

          // Layered organic leaves with clear shadow/sunlight contrast
          for (let i = 0; i < 3100; i++) {
            const x = rand() * s;
            const y = rand() * s;
            const rx = 2.6 + rand() * 5.6;
            const ry = 1.45 + rand() * 2.6;
            const rotation = rand() * Math.PI;
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(rotation);
            ctx.globalAlpha = 0.72 + rand() * 0.26;
            ctx.fillStyle = leafShades[Math.floor(rand() * leafShades.length)];
            ctx.beginPath();
            ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
            ctx.fill();
            if (rand() > 0.45) {
              ctx.globalAlpha = 0.22;
              ctx.strokeStyle = highlight;
              ctx.lineWidth = 0.75;
              ctx.beginPath();
              ctx.moveTo(-rx * 0.62, 0);
              ctx.lineTo(rx * 0.68, 0);
              ctx.stroke();
            }
            ctx.restore();
          }
          ctx.globalAlpha = 1;
        },
        seed
      )
    );

  const foliageLushMap = makeCanopyMap(
    178231,
    "#234527",
    ["#1A361D", "#2E5930", "#396935"],
    ["#2F5F31", "#3D7239", "#4B8442", "#5D964B", "#72AA58"],
    "rgba(205,232,162,0.72)"
  );
  const foliageOliveMap = makeCanopyMap(
    178237,
    "#3B4723",
    ["#2D381B", "#49562A", "#566330"],
    ["#4E5F2D", "#5F7135", "#71823F", "#84934A", "#95A256"],
    "rgba(225,222,158,0.68)"
  );
  const foliageGoldMap = makeCanopyMap(
    178243,
    "#5E431E",
    ["#4A3316", "#705024", "#7F5C2A"],
    ["#845D23", "#986E2B", "#AD7E33", "#BE903F", "#CCA250"],
    "rgba(255,228,156,0.72)"
  );
  const foliageDeepMap = makeCanopyMap(
    178259,
    "#183320",
    ["#122718", "#204128", "#2B5132"],
    ["#22472A", "#2D5934", "#37693B", "#457A45", "#568B50"],
    "rgba(182,216,158,0.62)"
  );
  const foliageAutumnMap = makeCanopyMap(
    178267,
    "#632F18",
    ["#4B2210", "#773A1D", "#8B4A22"],
    ["#8F3E1E", "#A64E22", "#BD6329", "#CE7A32", "#DC943E"],
    "rgba(255,212,135,0.76)"
  );
  const foliageOrnamentalMap = makeCanopyMap(
    178279,
    "#3A572A",
    ["#2E4620", "#4A6A34", "#5C7C40"],
    ["#4C7338", "#5E8644", "#719851", "#85AA5F", "#9EBA72"],
    "rgba(236,245,198,0.74)"
  );

  const foliageBump = reg(
    buildCanvasTex(
      512,
      1,
      1,
      false,
      (ctx, s, rand) => {
        ctx.fillStyle = "#6E6E6E";
        ctx.fillRect(0, 0, s, s);
        for (let i = 0; i < 3000; i++) {
          const x = rand() * s;
          const y = rand() * s;
          const rx = 2.6 + rand() * 5.6;
          const ry = 1.4 + rand() * 2.6;
          const value = 138 + Math.floor(rand() * 92);
          ctx.fillStyle = `rgb(${value},${value},${value})`;
          ctx.beginPath();
          ctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
          ctx.fill();
        }
      },
      178249
    )
  );

  // 7b. Furrowed Vertical Tree Bark + Bump
  const barkSeed = 654321;
  const barkMap = reg(
    buildCanvasTex(
      256,
      2,
      3,
      true,
      (ctx, s, rand) => {
        ctx.fillStyle = "#4C3A2D";
        ctx.fillRect(0, 0, s, s);
        const ridgeTones = ["#3B2C22", "#594536", "#665140", "#2F221A", "#4F4033"];
        for (let i = 0; i < 720; i++) {
          const x = rand() * s;
          const y = rand() * s;
          const w = 1.4 + rand() * 3.8;
          const h = 18 + rand() * 54;
          ctx.fillStyle = ridgeTones[Math.floor(rand() * ridgeTones.length)];
          ctx.globalAlpha = 0.45 + rand() * 0.4;
          ctx.fillRect(x, y, w, h);
          if (y + h > s) ctx.fillRect(x, y - s, w, h);
        }
        // Subtle mossy lichen flecks
        for (let i = 0; i < 90; i++) {
          ctx.fillStyle = "rgba(86, 108, 56, 0.24)";
          ctx.beginPath();
          ctx.ellipse(rand() * s, rand() * s, 2 + rand() * 4, 4 + rand() * 8, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      },
      barkSeed
    )
  );

  const barkBump = reg(
    buildCanvasTex(
      256,
      2,
      3,
      false,
      (ctx, s, rand) => {
        ctx.fillStyle = "#767676";
        ctx.fillRect(0, 0, s, s);
        for (let i = 0; i < 760; i++) {
          const v = 50 + Math.floor(rand() * 165);
          const x = rand() * s;
          const y = rand() * s;
          const w = 1.5 + rand() * 3.5;
          const h = 18 + rand() * 54;
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(x, y, w, h);
          if (y + h > s) ctx.fillRect(x, y - s, w, h);
        }
      },
      barkSeed
    )
  );

  // 8. Timber / Wood Grain + Bump
  const woodSeed = 882377;
  const woodMap = reg(
    buildCanvasTex(
      256,
      1,
      2,
      true,
      (ctx, s, rand) => {
        ctx.fillStyle = "#8D5B3C";
        ctx.fillRect(0, 0, s, s);
        for (let y = 0; y < s; y += 4) {
          ctx.fillStyle = rand() > 0.5 ? "rgba(65,35,18,0.22)" : "rgba(185,132,92,0.14)";
          ctx.fillRect(0, y, s, 2);
        }
      },
      woodSeed
    )
  );

  const woodBump = reg(
    buildCanvasTex(
      256,
      1,
      2,
      false,
      (ctx, s, rand) => {
        ctx.fillStyle = "#808080";
        ctx.fillRect(0, 0, s, s);
        for (let y = 0; y < s; y += 4) {
          const v = 90 + Math.floor(rand() * 80);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(0, y, s, 2);
        }
      },
      woodSeed
    )
  );

  // 9. Window Panes / Reflective Architectural Glass
  const windowMap = reg(
    buildCanvasTex(
      256,
      1,
      1,
      true,
      (ctx, s) => {
        const grad = ctx.createLinearGradient(0, 0, s * 0.7, s);
        grad.addColorStop(0, "#6695B2");
        grad.addColorStop(0.48, "#3B627D");
        grad.addColorStop(1, "#253D4F");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, s, s);

        // Subtle diagonal sky reflection highlight
        ctx.fillStyle = "rgba(225, 244, 255, 0.16)";
        ctx.beginPath();
        ctx.moveTo(20, 20);
        ctx.lineTo(s * 0.62, 20);
        ctx.lineTo(s * 0.34, s - 20);
        ctx.lineTo(20, s - 20);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = "#3A434E";
        ctx.lineWidth = 12;
        ctx.strokeRect(6, 6, s - 12, s - 12);
        ctx.strokeStyle = "#DCE4EA";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(s / 2, 10);
        ctx.lineTo(s / 2, s - 10);
        ctx.moveTo(10, s / 2);
        ctx.lineTo(s - 10, s / 2);
        ctx.stroke();
      },
      919393
    )
  );

  // 10. Solar Panels (512px monocrystalline silicon cells with chamfered corners & busbars)
  const solarMap = reg(
    buildCanvasTex(
      512,
      1,
      1,
      true,
      (ctx, s, rand) => {
        // Dark anodized inner gasket & silicon substrate
        ctx.fillStyle = "#161E29";
        ctx.fillRect(0, 0, s, s);

        const pad = 10;
        const inner = s - pad * 2;
        const cols = 6;
        const rows = 10;
        const cw = inner / cols;
        const ch = inner / rows;
        const gap = 2.6;
        const chamfer = 6.2;

        // Crisp silver-white Tedlar backsheet shows in inter-cell gaps & corner diamonds
        ctx.fillStyle = "#8DA8C4";
        ctx.fillRect(pad, pad, inner, inner);

        // Draw individual monocrystalline wafers with subtle per-cell tone & chamfered corners
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const x0 = pad + c * cw + gap * 0.5;
            const y0 = pad + r * ch + gap * 0.5;
            const w = cw - gap;
            const h = ch - gap;

            const shade = 0.92 + rand() * 0.16;
            const rCol = Math.round(13 * shade);
            const gCol = Math.round(29 * shade);
            const bCol = Math.round(54 * shade);
            ctx.fillStyle = `rgb(${rCol}, ${gCol}, ${bCol})`;

            ctx.beginPath();
            ctx.moveTo(x0 + chamfer, y0);
            ctx.lineTo(x0 + w - chamfer, y0);
            ctx.lineTo(x0 + w, y0 + chamfer);
            ctx.lineTo(x0 + w, y0 + h - chamfer);
            ctx.lineTo(x0 + w - chamfer, y0 + h);
            ctx.lineTo(x0 + chamfer, y0 + h);
            ctx.lineTo(x0, y0 + h - chamfer);
            ctx.lineTo(x0, y0 + chamfer);
            ctx.closePath();
            ctx.fill();

            // Subtle vertical twin silver busbars per wafer column
            ctx.fillStyle = "rgba(168, 198, 228, 0.34)";
            ctx.fillRect(x0 + w * 0.31, y0 + 1, 1.3, h - 2);
            ctx.fillRect(x0 + w * 0.69, y0 + 1, 1.3, h - 2);

            // Micro finger lines across each cell
            ctx.fillStyle = "rgba(120, 160, 200, 0.14)";
            for (let f = 1; f <= 3; f++) {
              ctx.fillRect(x0 + 2, y0 + (h * f) / 4, w - 4, 0.8);
            }
          }
        }

        // Subtle diagonal skylight sheen across tempered glass
        const sheen = ctx.createLinearGradient(0, 0, s, s * 0.85);
        sheen.addColorStop(0, "rgba(195, 232, 255, 0.14)");
        sheen.addColorStop(0.35, "rgba(160, 210, 255, 0.04)");
        sheen.addColorStop(0.7, "rgba(10, 20, 38, 0.02)");
        sheen.addColorStop(1, "rgba(195, 232, 255, 0.08)");
        ctx.fillStyle = sheen;
        ctx.fillRect(pad, pad, inner, inner);

        // Dark outer seal border
        ctx.strokeStyle = "#1E2632";
        ctx.lineWidth = pad;
        ctx.strokeRect(pad * 0.5, pad * 0.5, s - pad, s - pad);
      },
      957689
    )
  );

  // 11. Fountain Water
  const waterMap = reg(
    buildCanvasTex(
      256,
      2,
      2,
      true,
      (ctx, s, rand) => {
        ctx.fillStyle = "#5AA9C4";
        ctx.fillRect(0, 0, s, s);
        ctx.strokeStyle = "rgba(235,250,255,0.35)";
        ctx.lineWidth = 2;
        for (let i = 0; i < 24; i++) {
          ctx.beginPath();
          ctx.arc(rand() * s, rand() * s, 8 + rand() * 24, 0, Math.PI * 1.4);
          ctx.stroke();
        }
      },
      991943
    )
  );

  return {
    brickMap,
    brickBump,
    stuccoMap,
    stuccoBump,
    roofTileMap,
    roofTileBump,
    asphaltMap,
    asphaltBump,
    sidewalkMap,
    sidewalkBump,
    grassMap,
    grassBump,
    outskirtsGrassMap,
    outskirtsGrassBump,
    foliageLushMap,
    foliageOliveMap,
    foliageGoldMap,
    foliageDeepMap,
    foliageAutumnMap,
    foliageOrnamentalMap,
    foliageBump,
    barkMap,
    barkBump,
    woodMap,
    woodBump,
    windowMap,
    solarMap,
    waterMap,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
