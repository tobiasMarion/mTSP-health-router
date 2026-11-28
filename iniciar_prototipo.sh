#!/usr/bin/env bash
# ==============================================================================
# Script de Inicialização Rápida: Protótipo mTSP Health Router
# UBS Partenon - Porto Alegre / RS
# ==============================================================================

set -e

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
cd "$DIR"

echo "======================================================================"
echo "   Iniciando Servidor Integrado - Protótipo mTSP Health Router"
echo "   Unidade Básica de Saúde Partenon (Porto Alegre / RS)"
echo "======================================================================"

# 1. Localiza Python com as dependências
PYTHON_BIN=""
if [ -f "$DIR/acs_routing/.venv/bin/python" ]; then
    PYTHON_BIN="$DIR/acs_routing/.venv/bin/python"
elif command -v python3 &> /dev/null; then
    PYTHON_BIN="$(command -v python3)"
else
    echo "[ERRO] Python 3 não foi encontrado."
    exit 1
fi

echo "[1/3] Usando interpretador Python: $PYTHON_BIN"

# 2. Verifica se a porta 8000 já está respondendo de forma saudável
PORT=8000
LOG_FILE="/tmp/mtsp_health_router.log"
if curl -sf --max-time 2 "http://127.0.0.1:$PORT/api/status" >/dev/null 2>&1; then
    echo "[AVISO] Servidor já está ativo e respondendo em http://localhost:$PORT/"
else
    OLD_PIDS=$(lsof -Pi :$PORT -sTCP:LISTEN -t 2>/dev/null || true)
    if [ -n "$OLD_PIDS" ]; then
        echo "[AVISO] Processo travado detectado na porta $PORT (PID: $OLD_PIDS). Reiniciando..."
        kill -9 $OLD_PIDS 2>/dev/null || true
        sleep 1
    fi
    echo "[2/3] Iniciando backend Flask (acs_routing.web) na porta $PORT..."
    nohup "$PYTHON_BIN" -m acs_routing.web "$PORT" > "$LOG_FILE" 2>&1 < /dev/null &
    SERVER_PID=$!
    echo "       Servidor iniciado com PID $SERVER_PID (log em $LOG_FILE)."
    for _ in $(seq 1 20); do
        if curl -sf --max-time 2 "http://127.0.0.1:$PORT/api/status" >/dev/null 2>&1; then
            break
        fi
        sleep 0.25
    done
fi

# 3. Abre a interface no navegador
URL="http://127.0.0.1:$PORT/"
echo "[3/3] Abrindo interface no navegador: $URL"

if command -v open &> /dev/null; then
    open "$URL"
elif command -v xdg-open &> /dev/null; then
    xdg-open "$URL"
else
    echo "Abra seu navegador em: $URL"
fi

echo "======================================================================"
echo " Protótipo pronto e funcional (Backend Flask acs_routing.web)!"
echo " • Tela Inicial:        http://127.0.0.1:$PORT/tela_inicial/code.html"
echo " • Novo Planejamento:   http://127.0.0.1:$PORT/tela_forms/code.html"
echo " • Plano Atual:         http://127.0.0.1:$PORT/tela_agentes/code.html"
echo " • Fechamento do Dia:   http://127.0.0.1:$PORT/tela_atualiza%C3%A7%C3%A3o/code.html"
echo " • Fichas A4 de Campo:  http://127.0.0.1:$PORT/api/imprimir/ficha"
echo " • Baixar PDF Direto:   http://127.0.0.1:$PORT/api/exportar/pdf"
echo " • Status do Backend:   http://127.0.0.1:$PORT/api/status"
echo "======================================================================"
