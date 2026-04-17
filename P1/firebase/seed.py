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

    upsert_document("dns_records", "single.test.local", {
        "type": "single",
        "ip": "10.0.0.1",
        "health_check": {"type": "tcp", "timeout_ms": 3000, "retries": 3, "interval_s": 30}
    })

    upsert_document("dns_records", "multi.test.local", {
        "type": "multi",
        "ips": ["10.0.0.2", "10.0.0.3", "10.0.0.4"],
        "health_check": {"type": "tcp", "timeout_ms": 3000, "retries": 3, "interval_s": 30}
    })

    upsert_document("dns_records", "weight.test.local", {
        "type": "weight",
        "weighted_ips": [
            {"ip": "10.0.0.5", "weight": 70},
            {"ip": "10.0.0.6", "weight": 30}
        ],
        "health_check": {"type": "http", "timeout_ms": 3000, "retries": 3,
                          "interval_s": 30, "path": "/health", "expected_codes": [200]}
    })

    upsert_document("dns_records", "geo.test.local", {
        "type": "geo",
        "geo_ips": [
            {"country": "CR", "ips": ["10.0.0.7"]},
            {"country": "US", "ips": ["10.0.0.8"]}
        ],
        "health_check": {"type": "tcp", "timeout_ms": 3000, "retries": 3, "interval_s": 30}
    })

    upsert_document("dns_records", "roundtrip.test.local", {
        "type": "round-trip",
        "ips": ["10.0.0.9", "10.0.0.10"],
        "health_check": {"type": "tcp", "timeout_ms": 3000, "retries": 3, "interval_s": 30}
    })

    for ip in ["10.0.0.1", "10.0.0.2", "10.0.0.3", "10.0.0.4",
               "10.0.0.5", "10.0.0.6", "10.0.0.7", "10.0.0.8",
               "10.0.0.9", "10.0.0.10"]:
        upsert_document("ip_health", ip, {
            "healthy": True,
            "votes": {"checker-1": True},
            "latency_ms": {"checker-1": 10},
            "last_checked": "2026-04-17T00:00:00Z"
        })

    upsert_document("health_checkers", "checker-1", {
        "lat": 9.9281, "lon": -84.0907, "country": "CR", "city": "San Jose",
        "last_seen": "2026-04-17T00:00:00Z"
    })

    upsert_document("ip_to_country", "10.0.0.0_8", {
        "country": "CR", "lat": 9.9281, "lon": -84.0907
    })

    print("Seed completado.")


if __name__ == "__main__":
    seed()
