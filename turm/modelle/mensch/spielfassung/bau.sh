#!/bin/bash
# Baut mensch1..3_spiel.glb und mensch1..3_fern.glb aus koerper.glb, haare<N>, kleidung<N>, waffe<N> und prüft das Ergebnis.
#   ./bau.sh            alle drei Stufen (etwa 5 Minuten)
#   ./bau.sh 2          nur Stufe 2          NUR=spiel ./bau.sh  bzw.  NUR=fern ./bau.sh   nur eine Fassung
#   PAKETE=<Ordner>     Python-Pakete (Standard: ~/.cache/spielfassung_py, fehlende werden dort eingerichtet, nicht im Repo)
#   ZIELORDNER=<Ordner> anderswohin schreiben    QUELLE=<Ordner> Eingaben von anderswo
set -e
cd "$(dirname "$0")"
PAKETE="${PAKETE:-$HOME/.cache/spielfassung_py}"
export PYTHONPATH="$PAKETE${PYTHONPATH:+:$PYTHONPATH}" PYTHONDONTWRITEBYTECODE=1
python3 -c "import numpy, scipy, meshoptimizer, embreex" 2>/dev/null || python3 -m pip install --quiet --target "$PAKETE" numpy scipy 'meshoptimizer==0.2.30a0' embreex
python3 bau.py "$@"
node messen.mjs "$@"
