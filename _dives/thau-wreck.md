---
title: "Boat Wreck, Etang de Thau"
layout: single
author_profile: true
published: true        
# --- optional metadata, only for you / for the page header (the map does NOT read it) ---
site: "Ponton de la bordelaise"
date: 2026-12-13
dive_nr: 
---

**Dive Site:** Ponton de la bordelaise<br/>
**Dive Date:** 31 Oct 2026 

## Goals

Reason of the Dive

## Setup

**Camera:** GoPro Hero 10<br/>
**Lights:** - <br/>

**Software:** <br/>
(Structure from Motion) COLMAP (--version 4.1.0.dev0)<br/>
(Multi View Stereo) OpenMVS <br/>

**N. Images:** 1314 <br/>


## Structure from Motion and Multi View Stereo

Use the buttons to show the textured mesh, the point cloud, and the camera trajectory.

{% include components/photogrammetry-viewer.html
   glb="/assets/dives/models/thau_wreck/scene_texture.glb"
   ply="/assets/dives/models/thau_wreck/points3D.ply"
   traj="/assets/dives/models/thau_wreck/trajectory.txt"
   point_size="1.2" traj_color="#A30000"
   frustum_fraction="1.0" frustum_width="1" line_width="2"
%}

## Results

Observations, lessons learned.


<a href="{{'/dives/' | relative_url}}" class="btn btn--inverse">Back to the Dive Map</a>

