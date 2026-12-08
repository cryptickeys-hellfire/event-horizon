# Event Horizon

**Prompt 02, Question Reality.** An interactive scroll journey to the one place in the universe where time stops.

## What's in it

| Section | What you do | Under the hood |
|---|---|---|
| Hero | Move the mouse to sharpen the dot matrix; scroll to fall in | Real-time ray-traced Schwarzschild black hole in a fragment shader. Light rays are integrated along photon geodesics, so the accretion disk is gravitationally lensed into a halo, with Doppler beaming on the approaching side. Rendered once into a low-res target, then shown as a dot matrix that resolves into the full image. |
| 01 Spacetime | Grab the fabric, pull back and release to slingshot a marble. Switch between Earth, Sun, neutron star and black hole | A lit 3D rubber sheet of spacetime (three.js, soft shadows, bloom). Chrome marbles orbit, dent the sheet and leave light trails; near compact objects the orbits precess, and too close they get swallowed with a ripple. Live escape velocity and Schwarzschild radius. |
| 02 Density | Scroll | 42,000 particles morph Earth → Sun → white dwarf → neutron star → black hole, with "what it would weigh / how small it would be" at each stage. |
| Rift | Scroll | A pixel-crack transition tears the page open. |
| 03 The time machine | Pick a black hole, drag the distance slider, or press "1 hour = 7 years" | Real gravitational time dilation `1/√(1 − rₛ/r)`, two running clocks (yours vs Earth's), tidal stretching on a human figure, and the black hole re-rendered from your distance. |
| 04 Evidence | Scroll | The 2019 Event Horizon Telescope image of M87*, revealed from dots to photograph. |

## Run it locally

No build step. ES modules need to be served over HTTP (not opened as a file):

```bash
cd event-horizon
python -m http.server 5500
# open http://localhost:5500
```

Any static server works (`npx serve`, VS Code Live Server, etc.). Deploys as-is to GitHub Pages, Netlify or Vercel.

Needs a browser with WebGL 2 (any recent Chrome, Edge, Firefox or Safari). Needs an internet connection: three.js, Lenis, the fonts and the textures load from CDNs.

**Performance.** The black hole and the spacetime sandbox watch their own frame times. If a machine can't hold ~48 fps they step down on their own: lower pixel ratio, then lower ray-march resolution (black hole) or no bloom and cheaper shadows (sandbox). Canvases that are off screen don't render at all.

## Deploy

Push the folder to a GitHub repo, then Settings → Pages → Deploy from branch → `main` / root. Netlify or Vercel: drag the folder in, no build command.

## Files

```
index.html
css/style.css
js/main.js        scroll wiring, loader, captions
js/blackhole.js   ray-traced black hole + dot-matrix composite (two passes)
js/spacetime.js   3D spacetime sandbox (orbits, shadows, bloom)
js/morph.js       particle morph (five shapes blended in the vertex shader)
js/sections.js    rift transition, time machine, M87* reveal
```

## Libraries & assets (all loaded from CDNs)

- [three.js](https://threejs.org) 0.160 (MIT)
- [Lenis](https://github.com/darkroomengineering/lenis) 1.1 smooth scroll (MIT)
- Fonts: Clash Display and General Sans from [Fontshare](https://www.fontshare.com) (free licence)
- Earth texture: three.js examples (`earth_atmos_2048.jpg`), loaded from jsDelivr
- M87* image: Event Horizon Telescope Collaboration, CC BY 4.0, via [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Black_hole_-_Messier_87_crop_max_res.jpg)

## The physics, briefly

- Units of the Schwarzschild radius (rₛ = 2GM/c²). A photon's path bends by `a = −1.5·h²·r/|r|⁵`, where h is its angular momentum. The photon sphere is at 1.5 rₛ; the innermost stable orbit is at 3 rₛ.
- Time dilation for a static observer: `dτ/dt = √(1 − rₛ/r)`.
- Tidal stretch across a 2 m body: `Δa ≈ 2GM·L / r³`.
