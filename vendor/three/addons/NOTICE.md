# three.js-Addons

Unveränderte Dateien aus dem npm-Paket `three@0.187.0` (Ordner `examples/jsm/`), gleiche Unterordner,
damit die relativen Importe funktionieren. `three` wird über die Importmap der Seite aufgelöst.

| Datei | Zweck | Lizenz |
|---|---|---|
| `controls/OrbitControls.js` | Kamera drehen/zoomen/verschieben | MIT (three.js, siehe `../LICENSE`) |
| `loaders/STLLoader.js` | STL (binär + ASCII) | MIT (three.js) |
| `loaders/OBJLoader.js` | Wavefront OBJ | MIT (three.js) |
| `loaders/3MFLoader.js` | 3MF (ZIP + XML) | MIT (three.js) |
| `utils/BufferGeometryUtils.js` | von 3MFLoader benötigt | MIT (three.js) |
| `loaders/GLTFLoader.js` | glTF/GLB (Schachfiguren) | MIT (three.js) |
| `utils/SkeletonUtils.js` | von GLTFLoader benötigt | MIT (three.js) |
| `libs/fflate.module.js` | ZIP-Entpacken für 3MF, fflate 0.8.3 | MIT (Arjun Barrett, siehe `libs/fflate.LICENSE`) |

Genutzt von `druck/` (3D-Druck-Viewer) und `schach/` (3D-Brett).
