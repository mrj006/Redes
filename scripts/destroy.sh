#!/bin/bash

helm uninstall asterisk -n private || true

minikube stop