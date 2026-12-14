#!/bin/bash
# Двойной клик на Mac: запускает JARVIS и открывает браузер
cd "$(dirname "$0")"
if command -v python3 >/dev/null 2>&1; then python3 jarvis.py; else echo "Нужен Python 3: https://www.python.org/downloads/"; read -n1; fi
