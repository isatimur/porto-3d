#!/usr/bin/env python3
"""Measure the ground and the roofs of the Ribeira street page from DGT LiDAR tiles.

usage: street-lidar.py data/buildings.json data/street-lidar.json TILE.tif [TILE.tif ...]

Tiles named MDT-* give the ground, tiles named MDS-* give the roofs.
Metres, in the frame of scripts/build-street-data.mjs: y = 0 is the quay.
Needs rasterio, numpy, pyproj and shapely.
"""
import json
import sys
from pathlib import Path

import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.features import rasterize
from rasterio.merge import merge
from shapely.geometry import Polygon

DEG_E, DEG_N = 83830, 110574
HOME_LAT, HOME_LON = 41.1496, -8.611
ORIGIN_X, ORIGIN_Z = -60, 1000
QUAY_M = 4.6
PATCH = {"x0": 56, "z0": -124, "step": 1, "cols": 233, "rows": 149}
REACH_M = 900
PARTY_WALL_M = 0.9
MIN_CELLS = 24
EAVE_PERCENTILE = 30
MIN_HOUSE_M = 2.5
GROUND_REACH_M = 3


def to_degrees(x, z):
    return HOME_LON + (x + ORIGIN_X) / DEG_E, HOME_LAT - (z + ORIGIN_Z) / DEG_N


def mosaic_of(paths):
    tiles = [rasterio.open(path) for path in paths]
    raster, transform = merge(tiles)
    nodata = tiles[0].nodata
    surface = raster[0].astype(np.float32)
    if nodata is not None:
        surface[surface == nodata] = np.nan
    return surface, transform, Transformer.from_crs(4326, tiles[0].crs, always_xy=True)


def ground_patch(surface, transform, to_map):
    xs, zs = np.meshgrid(PATCH["x0"] + np.arange(PATCH["cols"]) * PATCH["step"], PATCH["z0"] + np.arange(PATCH["rows"]) * PATCH["step"])
    east, north = to_map.transform(*to_degrees(xs, zs))
    col = ((east - transform.c) / transform.a - 0.5).astype(int)
    row = ((north - transform.f) / transform.e - 0.5).astype(int)
    corners = [surface[row + dr, col + dc] for dr in (0, 1) for dc in (0, 1)]
    heights = np.mean(corners, axis=0) - QUAY_M
    return {**PATCH, "heights": [round(float(h), 1) for h in heights.ravel()]}


def eave_heights(buildings, surface, ground, transform, to_map):
    eaves = {}
    for number, building in enumerate(buildings):
        x = [(lon - HOME_LON) * DEG_E - ORIGIN_X for _, lon in building["p"]]
        z = [(HOME_LAT - lat) * DEG_N - ORIGIN_Z for lat, _ in building["p"]]
        if np.hypot(np.mean(x), np.mean(z)) > REACH_M or len(x) < 3:
            continue
        ring = Polygon([to_map.transform(lon, lat) for lat, lon in building["p"]]).buffer(0)
        if ring.is_empty:
            continue
        shape = ring.buffer(-PARTY_WALL_M)
        if shape.is_empty or shape.area < MIN_CELLS * transform.a**2:
            shape = ring
        west, south, east, north = ring.buffer(GROUND_REACH_M).bounds
        c0, c1 = int((west - transform.c) / transform.a), int((east - transform.c) / transform.a) + 1
        r0, r1 = int((north - transform.f) / transform.e), int((south - transform.f) / transform.e) + 1
        if c0 < 0 or r0 < 0 or c1 > surface.shape[1] or r1 > surface.shape[0]:
            continue
        window = rasterio.transform.from_origin(transform.c + c0 * transform.a, transform.f + r0 * transform.e, transform.a, -transform.e)
        mask = rasterize([shape], out_shape=(r1 - r0, c1 - c0), transform=window).astype(bool)
        roof = surface[r0:r1, c0:c1][mask]
        roof = roof[np.isfinite(roof)]
        if len(roof) < MIN_CELLS:
            continue
        eave = float(np.percentile(roof, EAVE_PERCENTILE))
        floor = float(np.nanmin(ground[r0:r1, c0:c1]))
        if eave - floor >= MIN_HOUSE_M:
            eaves[number] = round(eave - QUAY_M, 1)
    return eaves


def main():
    if len(sys.argv) < 4:
        sys.exit(__doc__)
    paths = {kind: [p for p in sys.argv[3:] if Path(p).name.startswith(kind)] for kind in ("MDT", "MDS")}
    ground, transform, to_map = mosaic_of(paths["MDT"])
    measured = {"source": "LiDAR © DGT (CC BY 4.0)", "ground": ground_patch(ground, transform, to_map), "eaves": {}}
    if paths["MDS"]:
        surface, roof_transform, _ = mosaic_of(paths["MDS"])
        if surface.shape != ground.shape or roof_transform != transform:
            sys.exit("the MDS tiles must cover the same rectangle as the MDT tiles")
        measured["eaves"] = eave_heights(json.load(open(sys.argv[1]))["buildings"], surface, ground, transform, to_map)
    json.dump(measured, open(sys.argv[2], "w"), separators=(",", ":"))
    print(len(measured["ground"]["heights"]), "ground points,", len(measured["eaves"]), "roofs")


main()
