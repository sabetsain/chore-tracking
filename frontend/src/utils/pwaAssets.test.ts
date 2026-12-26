import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const frontendRoot = path.resolve(__dirname, '../..');

describe('PWA assets & service worker (Iteration 2)', () => {
  it('manifest.json uses DESIGN.md Warm Minimalist colors', () => {
    const manifestPath = path.join(frontendRoot, 'public/manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));

    expect(manifest.theme_color).toBe('#28415C');
    expect(manifest.background_color).toBe('#F4EFEA');
  });

  it('index.html references /icon.svg and not /vite.svg', () => {
    const html = fs.readFileSync(path.join(frontendRoot, 'index.html'), 'utf-8');

    expect(html).toContain('href="/icon.svg"');
    expect(html).not.toContain('/vite.svg');
  });

  it('icon-192.png and icon-512.png are real PNG files', () => {
    const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const filename of ['icon-192.png', 'icon-512.png']) {
      const buf = fs.readFileSync(path.join(frontendRoot, 'public', filename));
      expect(buf.subarray(0, 8).equals(pngSignature)).toBe(true);
      expect(buf.length).toBeGreaterThan(1024);
    }
  });

  it('sw.js uses POST with to_state, reads appliance_id, and has no silent catch', () => {
    const sw = fs.readFileSync(path.join(frontendRoot, 'public/sw.js'), 'utf-8');

    expect(sw).toContain('data.appliance_id');
    expect(sw).toContain("method: 'POST'");
    expect(sw).toContain('to_state');
    expect(sw).toContain('/?action=empty&applianceId=');
    expect(sw).not.toContain('.catch(() => {})');
  });
});
