import * as THREE from 'three';

const font = '600 17px "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
const lineWidth = 157;
const lineHeight = 22;

/** Billboard ink stays with the blade; the texture exists only while a leaf carries words. */
export function makeLeafLettering(text: string) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  ctx.font = font;
  // Break at word boundaries when possible. Long unspaced words can wrap between graphemes.
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('ko', { granularity: 'grapheme' }) : null;
  const lines: string[] = [];
  let line = '';
  for (const word of text.trim().split(/\s+/u)) {
    const joined = line ? line + ' ' + word : word;
    if (ctx.measureText(joined).width <= lineWidth) { line = joined; continue; }
    if (line) lines.push(line);
    line = '';
    const letters = segmenter ? Array.from(segmenter.segment(word), item => item.segment) : Array.from(word);
    for (const segment of letters) {
      if (line && ctx.measureText(line + segment).width > lineWidth) { lines.push(line); line = ''; }
      line += segment;
    }
  }
  if (line) lines.push(line);
  const width = Math.ceil(Math.max(...lines.map(row => ctx.measureText(row).width))) + 12;
  const height = lines.length * lineHeight + 6;
  const density = 2;
  canvas.width = width * density;
  canvas.height = height * density;
  ctx.scale(density, density);
  ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round'; ctx.lineWidth = 3.7; ctx.strokeStyle = '#ffedb2'; ctx.fillStyle = '#382b1c';
  lines.forEach((row, index) => {
    const y = (index + .5) * lineHeight + 3;
    ctx.strokeText(row, width / 2, y); ctx.fillText(row, width / 2, y);
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map, depthWrite: false, depthTest: false, sizeAttenuation: false, fog: false, toneMapped: false });
  const sprite = new THREE.Sprite(material);
  sprite.renderOrder = 4;
  return { text, sprite, width, height };
}
