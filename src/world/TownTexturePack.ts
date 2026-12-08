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

  // 4. Worn Town Asphalt + Bump
  const roadSeed = 479909;
  const asphaltMap = reg(
    buildCanvasTex(
      512,
      8,
      2,
      true,
      (ctx, s, rand) => {
        ctx.fillStyle = "#596069";
        ctx.fillRect(0, 0, s, s);
        for (let i = 0; i < 3600; i++) {
          const v = 68 + Math.floor(rand() * 46);
          ctx.fillStyle = `rgba(${v},${v + 2},${v + 5},0.26)`;
          ctx.fillRect(rand() * s, rand() * s, 2 + rand() * 3, 2 + rand() * 3);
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
        ctx.fillStyle = "#D8D0C0";
        ctx.fillRect(0, 0, s, s);
        const step = s / 4;
        ctx.strokeStyle = "rgba(130,120,104,0.35)";
        ctx.lineWidth = 2;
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
        for (let i = 0; i < 1400; i++) {
          ctx.fillStyle = rand() > 0.5 ? "rgba(255,250,240,0.14)" : "rgba(120,110,95,0.12)";
          ctx.fillRect(rand() * s, rand() * s, 3 + rand() * 6, 3 + rand() * 6);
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

  // 6. Meadow / Park Grass + Bump
  const grassSeed = 746773;
  const grassMap = reg(
    buildCanvasTex(
      512,
      14,
      14,
      true,
      (ctx, s, rand) => {
        ctx.fillStyle = "#7D9B4C";
        ctx.fillRect(0, 0, s, s);
        const patches = ["#89A654", "#6F8C42", "#97AE5C", "#65803B"];
        for (let i = 0; i < 2200; i++) {
          ctx.fillStyle = patches[Math.floor(rand() * patches.length)];
          ctx.globalAlpha = 0.35;
          ctx.fillRect(rand() * s, rand() * s, 3 + rand() * 8, 3 + rand() * 8);
        }
        ctx.globalAlpha = 1;
      },
      grassSeed
    )
  );

  const grassBump = reg(
    buildCanvasTex(
      512,
      14,
      14,
      false,
      (ctx, s, rand) => {
        ctx.fillStyle = "#707070";
        ctx.fillRect(0, 0, s, s);
        for (let i = 0; i < 2800; i++) {
          const v = 85 + Math.floor(rand() * 105);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(rand() * s, rand() * s, 2, 4 + rand() * 4);
        }
      },
      grassSeed
    )
  );

  // 7. Timber / Wood Grain + Bump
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

  // 8. Window Panes / Glass
  const windowMap = reg(
    buildCanvasTex(
      256,
      1,
      1,
      true,
      (ctx, s) => {
        ctx.fillStyle = "#3E5B6E";
        ctx.fillRect(0, 0, s, s);
        ctx.strokeStyle = "#EFE9DC";
        ctx.lineWidth = 10;
        ctx.strokeRect(5, 5, s - 10, s - 10);
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(s / 2, 8);
        ctx.lineTo(s / 2, s - 8);
        ctx.moveTo(8, s / 2);
        ctx.lineTo(s - 8, s / 2);
        ctx.stroke();
      },
      919393
    )
  );

  // 9. Solar Panels
  const solarMap = reg(
    buildCanvasTex(
      256,
      1,
      1,
      true,
      (ctx, s) => {
        ctx.fillStyle = "#1E3A5F";
        ctx.fillRect(0, 0, s, s);
        ctx.strokeStyle = "#67B3D9";
        ctx.lineWidth = 2;
        const step = s / 8;
        for (let i = 0; i <= 8; i++) {
          ctx.beginPath();
          ctx.moveTo(i * step, 0);
          ctx.lineTo(i * step, s);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, i * step);
          ctx.lineTo(s, i * step);
          ctx.stroke();
        }
      },
      957689
    )
  );

  // 10. Fountain Water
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
