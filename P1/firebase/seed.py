#!/usr/bin/env python3
"""Carga registros de prueba en Firestore via REST API."""
import os
import json
import urllib.request
import urllib.error

PROJECT_ID = os.environ["FIREBASE_PROJECT_ID"]
API_KEY = os.environ["FIREBASE_API_KEY"]
BASE_URL = f"https://firestore.googleapis.com/v1/projects/{PROJECT_ID}/databases/(default)/documents"


def firestore_value(python_value):
    if isinstance(python_value, bool):
        return {"booleanValue": python_value}
    if isinstance(python_value, int):
        return {"integerValue": str(python_value)}
    if isinstance(python_value, float):
        return {"doubleValue": python_value}
    if isinstance(python_value, str):
        return {"stringValue": python_value}
    if isinstance(python_value, list):
        return {"arrayValue": {"values": [firestore_value(v) for v in python_value]}}
    if isinstance(python_value, dict):
        return {"mapValue": {"fields": {k: firestore_value(v) for k, v in python_value.items()}}}
    raise ValueError(f"Tipo no soportado: {type(python_value)}")


def to_firestore_doc(data):
    return {"fields": {k: firestore_value(v) for k, v in data.items()}}


def upsert_document(collection, doc_id, data):
    url = f"{BASE_URL}/{collection}/{doc_id}?key={API_KEY}"
    body = json.dumps(to_firestore_doc(data)).encode()
    req = urllib.request.Request(url, data=body, method="PATCH",
                                  headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req) as resp:
            print(f"  OK {collection}/{doc_id} ({resp.status})")
    except urllib.error.HTTPError as e:
        print(f"  ERROR {collection}/{doc_id}: {e.code} {e.read().decode()}")


def seed():
    print("Cargando registros de prueba...")

    # IPs reales de servidores DNS públicos — el Health Checker puede verificarlas
    # via TCP port 53 que siempre está abierto en estos servidores.
    upsert_document("dns_records", "single.test.local", {
        "type": "single",
        "ip": "8.8.8.8",
        "health_check": {"type": "tcp", "port": 53, "timeout_ms": 3000, "retries": 3, "interval_s": 30}
    })

    upsert_document("dns_records", "multi.test.local", {
        "type": "multi",
        "ips": ["8.8.8.8", "1.1.1.1", "8.8.4.4"],
        "health_check": {"type": "tcp", "port": 53, "timeout_ms": 3000, "retries": 3, "interval_s": 30}
    })

    upsert_document("dns_records", "weight.test.local", {
        "type": "weight",
        "weighted_ips": [
            {"ip": "8.8.8.8", "weight": 70},
            {"ip": "1.1.1.1", "weight": 30}
        ],
        "health_check": {"type": "tcp", "port": 53, "timeout_ms": 3000, "retries": 3, "interval_s": 30}
    })

    # geo.test.local incluye varios países para demostrar geo-routing sin configuración manual.
    # Para simular que el cliente viene de otro país durante la demo, cambiar el CIDR
    # 10.244.0.0/16 en ip_to_country al código de país deseado (ver entradas abajo).
    upsert_document("dns_records", "geo.test.local", {
        "type": "geo",
        "geo_ips": [
            {"country": "CR", "ips": ["8.8.8.8"]},
            {"country": "CO", "ips": ["1.1.1.1"]},
            {"country": "MX", "ips": ["8.8.4.4"]},
            {"country": "ES", "ips": ["9.9.9.9"]},
            {"country": "default", "ips": ["208.67.222.222"]}
        ],
        "health_check": {"type": "tcp", "port": 53, "timeout_ms": 3000, "retries": 3, "interval_s": 30}
    })

    upsert_document("dns_records", "roundtrip.test.local", {
        "type": "round-trip",
        "ips": ["8.8.8.8", "1.1.1.1"],
        "health_check": {"type": "tcp", "port": 53, "timeout_ms": 3000, "retries": 3, "interval_s": 30}
    })

    for ip in ["8.8.8.8", "1.1.1.1", "8.8.4.4", "9.9.9.9", "208.67.222.222"]:
        upsert_document("ip_health", ip, {
            "healthy": True,
            "votes": {"checker-1": True},
            "latency_ms": {"checker-1": 5},
            "last_checked": "2026-04-17T00:00:00Z"
        })

    upsert_document("health_checkers", "checker-1", {
        "lat": 9.9281, "lon": -84.0907, "country": "CR", "city": "San Jose",
        "last_seen": "2026-04-17T00:00:00Z"
    })

    # 10.244.0.0/16 es el rango de IPs de los pods en kind — se mapea a CR por defecto.
    # Para simular otro país durante la demo, cambiar este documento a CO, MX, ES, etc.
    # Ejemplo: PUT /api/ip_to_country/10.244.0.0~16  {"country":"CO","lat":4.711,"lon":-74.072}
    upsert_document("ip_to_country", "10.244.0.0_16", {
        "country": "CR", "lat": 9.9281, "lon": -84.0907
    })
    # Rangos adicionales pre-cargados para referencia y pruebas manuales
    upsert_document("ip_to_country", "10.100.0.0_24", {
        "country": "CO", "lat": 4.7110, "lon": -74.0721
    })
    upsert_document("ip_to_country", "10.101.0.0_24", {
        "country": "MX", "lat": 19.4326, "lon": -99.1332
    })
    upsert_document("ip_to_country", "10.102.0.0_24", {
        "country": "ES", "lat": 40.4168, "lon": -3.7038
    })

    print("Seed completado.")


if __name__ == "__main__":
    seed()
