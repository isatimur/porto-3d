#!/usr/bin/env python3
"""Sample DGT LiDAR ground tiles (MDT-50cm GeoTIFF) at the nodes of the fine terrain grid.

usage: lidar-samples.py GRID.json OUT.json data/roads.json data/nature.json TILE.tif [TILE.tif ...]

GRID.json comes from `node scripts/merge-lidar.mjs --grid GRID.json`.
The ground under every mapped bridge is filled in from both sides, because
the LiDAR ground model keeps pieces of the decks.
Needs rasterio, numpy, pyproj and shapely.
"""
import json
import sys

import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.features import rasterize
from rasterio.fill import fillnodata
from rasterio.merge import merge
from shapely.geometry import LineString, Polygon

WINDOW_M = 8
BANK_WINDOW_M = 24
SHORE_M = 1.6
EDGE_FADE_M = 60
LAND_HALF_WIDTH_M = 16
WATER_HALF_WIDTH_M = 45
WATER_LEVEL_M = -0.5
FILL_REACH_M = 80


def box_mean(raster, size):
    padded = np.pad(raster, ((size, size), (size, size)), mode="edge").astype(np.float64)
    total = np.pad(padded.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
    half = size // 2
    top, left = size - half, size - half
    rows, cols = raster.shape
    r = np.arange(rows)[:, None] + top
    c = np.arange(cols)[None, :] + left
    window = total[r + size, c + size] - total[r, c + size] - total[r + size, c] + total[r, c]
    return window / size**2


def land_mean(ground, size):
    land = ground > SHORE_M
    share = box_mean(land, size)
    total = box_mean(np.where(land, ground, 0), size)
    return np.where(share > 1e-6, total / np.maximum(share, 1e-6), WATER_LEVEL_M)


def node_heights(ground, metres_per_cell):
    at_node = land_mean(ground, round(WINDOW_M / metres_per_cell))
    nearby_bank = land_mean(ground, round(BANK_WINDOW_M / metres_per_cell))
    return np.where(at_node > SHORE_M, at_node, nearby_bank)


def bridge_lines(roads_path, to_map):
    return [
        LineString([to_map.transform(lon, lat) for lat, lon in way["pts"]])
        for way in json.load(open(roads_path))["features"]
        if way.get("t", {}).get("br")
    ]


def water_polygons(nature_path, to_map):
    polygons = []
    for area in json.load(open(nature_path))["areas"]:
        if area["k"] == "water":
            outer, *holes = [[to_map.transform(lon, lat) for lat, lon in ring] for ring in area["r"] if len(ring) > 2]
            polygons.append(Polygon(outer, holes).buffer(0))
    return [p for p in polygons if not p.is_empty]


def without_bridges(ground, transform, lines, water):
    def covered(shapes):
        return rasterize(shapes, out_shape=ground.shape, transform=transform).astype(bool)

    over_land = covered([line.buffer(LAND_HALF_WIDTH_M, cap_style="flat") for line in lines])
    over_water = covered([line.buffer(WATER_HALF_WIDTH_M) for line in lines]) & covered(water)
    ground = ground.copy()
    ground[over_water] = WATER_LEVEL_M
    reach = round(FILL_REACH_M / transform.a)
    return fillnodata(ground, mask=~over_land | over_water, max_search_distance=reach, smoothing_iterations=2)


def main():
    if len(sys.argv) < 6:
        sys.exit(__doc__)
    grid = json.load(open(sys.argv[1]))
    tiles = [rasterio.open(path) for path in sys.argv[5:]]
    to_map = Transformer.from_crs(4326, tiles[0].crs, always_xy=True)
    mosaic, transform = merge(tiles, nodata=-999.0)
    ground = mosaic[0]
    if (ground == -999.0).any():
        sys.exit("the tiles leave holes in their common rectangle: pass a full rectangle")
    ground = without_bridges(ground, transform, bridge_lines(sys.argv[3], to_map), water_polygons(sys.argv[4], to_map))
    smooth = node_heights(ground, transform.a)

    box = grid["bbox"]
    lon = np.linspace(box["w"], box["e"], grid["cols"])
    lat = np.linspace(box["s"], box["n"], grid["rows"])
    lon_grid, lat_grid = np.meshgrid(lon, lat)
    x, y = to_map.transform(lon_grid, lat_grid)
    col = np.floor((x - transform.c) / transform.a).astype(int)
    row = np.floor((y - transform.f) / transform.e).astype(int)
    rows, cols = ground.shape
    inside = (row >= 0) & (row < rows) & (col >= 0) & (col < cols)
    to_edge = np.minimum.reduce([row, rows - 1 - row, col, cols - 1 - col]) * transform.a
    weight = np.clip(to_edge / EDGE_FADE_M, 0, 1)

    nodes = np.flatnonzero(inside)
    samples = {
        "nodes": nodes.tolist(),
        "heights": [round(float(h), 2) for h in smooth[row[inside], col[inside]]],
        "weights": [round(float(w), 3) for w in weight[inside]],
    }
    json.dump(samples, open(sys.argv[2], "w"))
    print(f"{len(nodes)} grid nodes sampled from {len(tiles)} tiles")


main()
