#!/bin/bash

set -e

echo "Iniciando cluster de Kubernetes..."

minikube start

echo "Creando namespaces del proyecto..."

kubectl apply -f kubernetes/namespaces.yaml

echo "Cluster listo"