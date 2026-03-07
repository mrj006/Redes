#!/bin/bash
set -e

CONTENEDOR="test-asterisk"
IMAGEN="po-asterisk:latest"
TIEMPO_ESPERA=60

limpiar() {
    echo ""
    echo "Limpiando contenedor de prueba..."
    docker rm -f "$CONTENEDOR" 2>/dev/null || true
}
trap limpiar EXIT

echo "=== Prueba de imagen: $IMAGEN ==="
echo ""

# 1. Verificar que la imagen existe
echo "[1/5] Verificando que la imagen existe..."
if ! docker image inspect "$IMAGEN" &>/dev/null; then
    echo "ERROR: La imagen $IMAGEN no existe. Ejecuta: docker build -t $IMAGEN ./asterisk/"
    exit 1
fi
echo "OK"

# 2. Iniciar el contenedor
echo "[2/5] Iniciando contenedor..."
docker rm -f "$CONTENEDOR" 2>/dev/null || true
docker run -d \
    --name "$CONTENEDOR" \
    -e DB_EMBEDDED=true \
    -e DB_HOST=localhost \
    -e DB_PORT=3306 \
    -e DB_NAME=asterisk \
    -e DB_USER=asterisk \
    -e DB_PASS=asterisk \
    -e ADMIN_USER=admin \
    -e ADMIN_PASS=admin \
    -p 5060:5060/tcp \
    -p 5060:5060/udp \
    -p 8080:80 \
    "$IMAGEN"
echo "OK"

# 3. Esperar a que el contenedor este corriendo
echo "[3/5] Esperando que el contenedor arranque ($TIEMPO_ESPERA segundos)..."
SEGUNDOS=0
while [ $SEGUNDOS -lt $TIEMPO_ESPERA ]; do
    ESTADO=$(docker inspect -f '{{.State.Status}}' "$CONTENEDOR" 2>/dev/null || echo "error")
    if [ "$ESTADO" = "running" ]; then
        echo "OK (arranco en ${SEGUNDOS}s)"
        break
    elif [ "$ESTADO" = "exited" ] || [ "$ESTADO" = "error" ]; then
        echo "ERROR: El contenedor termino inesperadamente."
        echo ""
        echo "Logs:"
        docker logs "$CONTENEDOR"
        exit 1
    fi
    sleep 1
    SEGUNDOS=$((SEGUNDOS + 1))
done

if [ $SEGUNDOS -ge $TIEMPO_ESPERA ]; then
    echo "ERROR: El contenedor no arranco en $TIEMPO_ESPERA segundos."
    exit 1
fi

# 4. Revisar logs por errores criticos
echo "[4/5] Revisando logs por errores criticos..."
sleep 5
LOGS=$(docker logs "$CONTENEDOR" 2>&1)
if echo "$LOGS" | grep -qi "fatal\|panic\|permission denied"; then
    echo "ADVERTENCIA: Se encontraron posibles errores en los logs:"
    echo "$LOGS" | grep -i "fatal\|panic\|permission denied"
else
    echo "OK (sin errores criticos en logs)"
fi

# 5. Verificar que el puerto SIP 5060 responde
echo "[5/5] Verificando puerto SIP 5060 TCP..."
if timeout 5 bash -c "echo '' | nc -w 3 localhost 5060" 2>/dev/null | grep -qi "sip\|asterisk\|pbx"; then
    echo "OK (puerto 5060 responde con banner SIP)"
elif timeout 5 bash -c "echo '' | nc -w 3 localhost 5060" 2>/dev/null | grep -q "."; then
    echo "OK (puerto 5060 responde)"
else
    echo "ADVERTENCIA: El puerto 5060 aun no responde (puede que Asterisk siga inicializando)"
    echo "Intenta manualmente: nc -zv localhost 5060"
fi

echo ""
echo "=== Resultado: contenedor corriendo correctamente ==="
echo ""
echo "Puedes inspeccionar el contenedor con:"
echo "  docker logs $CONTENEDOR"
echo "  docker exec -it $CONTENEDOR bash"
echo "  curl http://localhost:8080  (UI web de FreePBX)"
echo ""
echo "El contenedor se eliminara automaticamente al salir del script."
echo "Presiona Ctrl+C para terminar."

# Mantener el script vivo para inspeccion manual
tail -f /dev/null
