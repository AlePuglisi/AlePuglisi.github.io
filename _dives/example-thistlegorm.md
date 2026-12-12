---
title: "SS Thistlegorm - photogrammetry survey (EXAMPLE)"
layout: single
author_profile: true
published: false        # <- delete this line to publish; the page then lives at /dives/example-thistlegorm/
# --- optional metadata, only for you / for the page header (the map does NOT read it) ---
site: "SS Thistlegorm (Wreck)"
date: 2026-04-28
dive_nr: 45
---

**Site:** SS Thistlegorm, Red Sea &nbsp;|&nbsp; **Date:** 28 Apr 2026 &nbsp;|&nbsp; **Max depth:** 29 m

## Goals
What you wanted to capture and why.

## Setup
Camera, lights, vehicle / diver transects, software (COLMAP, Metashape, ...).

## 3D result: textured mesh + point cloud
Use the checkboxes to switch between the textured mesh and the point cloud (they share the same coordinate frame).

{% include photogrammetry-viewer.html
   obj="/assets/dives/models/thistlegorm/model.obj"
   mtl="/assets/dives/models/thistlegorm/model.mtl"
   ply="/assets/dives/models/thistlegorm/cloud.ply"
   rotate_x="-90" %}

Only a mesh? Leave out `ply`. Only a point cloud? Leave out `obj` and `mtl`.

### Alternative: a single GLB (smaller, loads faster)
{% include model-viewer.html src="/assets/dives/models/thistlegorm/model.glb" height="450px" %}

## Results
Number of images, reprojection error, observations, lessons learned.

[&larr; Back to the dive map]({{ '/dives/' | relative_url }})
