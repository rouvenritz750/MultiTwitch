#!/bin/bash
# Baut felsen.glb, baeume.glb und buesche.glb aus den .sculta-Skripten (siehe bau.py).   ./bau.sh [felsen|baeume|buesche …]
#   SCULTA=<Programm>   PAKETE=<Ordner> mit den Python-Paketen (fehlende werden dort eingerichtet)   ZIELORDNER=<Ordner>
set -e
cd "$(dirname "$0")"
PAKETE="${PAKETE:-$HOME/.cache/spielfassung_py}"
export PYTHONPATH="$PAKETE${PYTHONPATH:+:$PYTHONPATH}" PYTHONDONTWRITEBYTECODE=1
python3 -c "import numpy, scipy, meshoptimizer, embreex" 2>/dev/null || python3 -m pip install --quiet --target "$PAKETE" numpy scipy 'meshoptimizer==0.2.30a0' embreex
python3 bau.py "$@"
python3 pruefe.py 
