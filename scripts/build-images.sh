#!/bin/bash

set -e

echo "Usando docker interno de Minikube"

eval $(minikube docker-env)

echo "Construyendo imagen de Asterisk"

docker build -t asterisk-server ./docker/asterisk