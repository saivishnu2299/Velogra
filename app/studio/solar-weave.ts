import type { Template } from "./templates";

export const solarWeave: Template = {
  id: "solar",
  name: "Solar weave",
  category: "GENERATIVE",
  description: "A shifting knot of light, drawn one thread at a time.",
  tip: "Move across the canvas to twist the weave. More detail adds finer threads.",
  hue: 15,
  color: "#ff7746",
  code: `// Solar weave
// Draw a family of closed curves around a twisting ring.
let phase = 0;
let twist = 0;

function setup() {
  createCanvas(900, 900);
  pixelDensity(1);
  frameRate(30);
}

function draw() {
  const { hue, density, speed } = window.studio;
  const pointer = mouseX > 0 && mouseX < width ? mouseX / width - 0.5 : 0;
  twist += (pointer - twist) * 0.05;
  phase += speed * 0.00023;

  background("#0d0d10");
  translate(width / 2, height / 2);
  rotate(-0.35);
  const pen = drawingContext;
  pen.globalCompositeOperation = "lighter";
  pen.lineWidth = 1.15;

  // Each thread follows the same loop at a slightly different angle.
  const count = density * 2;
  for (let i = 0; i < count; i++) {
    const u = i / count;
    const spin = u * 4.5 + phase + twist * 2;
    const tint = hue + 43 - u * 135;
    pen.strokeStyle = "hsla(" + tint + ", 100%, 53%, 0.62)";
    pen.beginPath();
    for (let j = 0; j <= 240; j++) {
      const a = TWO_PI * j / 240;
      const wave = 3 * a + spin + 0.5 * sin(phase + 2 * a);
      const radius = 274 + 98 * cos(wave);
      const x = radius * cos(a);
      const y = radius * sin(a) * 0.66 + 118 * sin(wave);
      pen.lineTo(x, y);
    }
    pen.closePath();
    pen.stroke();
  }
  pen.globalCompositeOperation = "source-over";
}
`,
};
