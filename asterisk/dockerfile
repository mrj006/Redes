FROM ubuntu:20.04

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update -y && apt-get upgrade -y

#Dependencias
RUN apt-get install -y \
 unzip git gnupg2 curl \
 libnewt-dev libssl-dev libncurses5-dev \
 subversion libsqlite3-dev build-essential \
 libjansson-dev libxml2-dev uuid-dev \
 wget sudo

WORKDIR /usr/src

RUN wget http://downloads.asterisk.org/pub/telephony/asterisk/asterisk-18-current.tar.gz

RUN tar -xvzf asterisk-18-current.tar.gz && \
    mv asterisk-18.* asterisk

WORKDIR /usr/src/asterisk

# Instalar Asterisk
RUN contrib/scripts/get_mp3_source.sh

RUN contrib/scripts/install_prereq install

RUN ./configure

RUN make -j2

RUN make install

RUN make samples

RUN make config

RUN ldconfig

#Configuracion asterisk
RUN groupadd asterisk

RUN useradd -r -d /var/lib/asterisk -g asterisk asterisk

RUN usermod -aG audio,dialout asterisk


RUN chown -R asterisk:asterisk /etc/asterisk

RUN chown -R asterisk:asterisk /var/lib/asterisk

RUN chown -R asterisk:asterisk /var/log/asterisk

RUN chown -R asterisk:asterisk /var/spool/asterisk

RUN chown -R asterisk:asterisk /usr/lib/asterisk

####
RUN sed -i 's/^;runuser.*/runuser = asterisk/' /etc/asterisk/asterisk.conf

RUN sed -i 's/^;rungroup.*/rungroup = asterisk/' /etc/asterisk/asterisk.conf

####
RUN sed -i 's";\\[radius\\]"[radius]"g' /etc/asterisk/cdr.conf || true

RUN sed -i 's";radiuscfg => /usr/local/etc/radiusclient-ng/radiusclient.conf"radiuscfg => /etc/radcli/radiusclient.conf"g' /etc/asterisk/cdr.conf || true

RUN sed -i 's";radiuscfg => /usr/local/etc/radiusclient-ng/radiusclient.conf"radiuscfg => /etc/radcli/radiusclient.conf"g' /etc/asterisk/cel.conf || true

####
EXPOSE 5060/udp
EXPOSE 5060/tcp

# Iniciar Asterisk
CMD ["asterisk","-f","-vv"]