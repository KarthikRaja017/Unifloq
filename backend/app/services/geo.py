"""Geofence helpers: haversine distance + radius check (pure, no I/O)."""
import math

EARTH_RADIUS_M = 6_371_000.0


def _validate(lat, lng):
    lat, lng = float(lat), float(lng)
    if not -90 <= lat <= 90 or not -180 <= lng <= 180:
        raise ValueError("latitude/longitude out of range")
    return lat, lng


def haversine_m(lat1, lng1, lat2, lng2):
    """Great-circle distance in metres between two coordinates."""
    lat1, lng1 = _validate(lat1, lng1)
    lat2, lng2 = _validate(lat2, lng2)
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    return round(2 * EARTH_RADIUS_M * math.asin(min(1.0, math.sqrt(a))), 2)


def check_geofence(lat, lng, office_lat, office_lng, radius_m):
    """Return {distance_m, radius_m, within} for a point vs the office."""
    distance = haversine_m(lat, lng, office_lat, office_lng)
    radius = float(radius_m)
    return {"distance_m": distance, "radius_m": radius, "within": distance <= radius}
