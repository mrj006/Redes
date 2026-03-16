#!/bin/bash

set -e

echo "Desplegando Asterisk..."

helm upgrade --install asterisk ./charts/asterisk -n private

echo "Estado del deployment"

kubectl get pods -n private