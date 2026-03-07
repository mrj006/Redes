FROM tiredofit/freepbx:latest

# Puertos SIP (TCP y UDP) y administracion web de FreePBX
EXPOSE 5060/tcp
EXPOSE 5060/udp
EXPOSE 80/tcp

# Variables de entorno requeridas por tiredofit/freepbx
ENV DB_EMBEDDED=true \
    DB_HOST=localhost \
    DB_PORT=3306 \
    DB_NAME=asterisk \
    DB_USER=asterisk \
    DB_PASS=asterisk \
    ADMIN_USER=admin \
    ADMIN_PASS=admin \
    RTP_START=10000 \
    RTP_FINISH=10100
