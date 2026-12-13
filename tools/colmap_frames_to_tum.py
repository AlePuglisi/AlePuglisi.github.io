#!/usr/bin/env python3
"""Convert a COLMAP trajectory to TUM format (camera-to-world), for the 3D viewer.

Supported inputs (auto-detected):
  * frames.txt  (COLMAP >= 3.12 rig format)  FRAME_ID RIG_ID QW QX QY QZ TX TY TZ ...   [rig_from_world]
  * images.txt  (classic COLMAP)             IMAGE_ID QW QX QY QZ TX TY TZ CAMERA_ID NAME [cam_from_world]
COLMAP stores the WORLD->CAMERA transform; TUM wants the pose of the camera IN the world, so every pose is inverted:
      R_wc = R^T ,  C = -R^T t

Output lines:  timestamp tx ty tz qx qy qz qw        (TUM order: quaternion x y z w)
There is no real timestamp, so the frame (or image) number is used. Use --fps to turn it into seconds.

Camera axes: by default the output keeps COLMAP's camera convention (x right, y down, z FORWARD), which is what
photogrammetry-viewer.html expects (traj_camera="colmap"). Add --opengl to rotate the camera axes to the OpenGL
convention (looking down -Z), as used by the SurfSLAM page (then use traj_camera="opengl" in the include).

Usage:
    python3 colmap_frames_to_tum.py frames.txt                    # -> frames_tum.txt
    python3 colmap_frames_to_tum.py frames.txt -o trajectory.txt --fps 10
    python3 colmap_frames_to_tum.py images.txt --opengl

NOTE: for a rig with several cameras, frames.txt holds the RIG pose. With a single camera (identity sensor_from_rig,
the usual case) rig pose == camera pose. For multi-camera rigs, convert only the reference sensor's pose or ask me.
"""
import argparse, math, pathlib, sys


def qmul(a, b):
    aw, ax, ay, az = a; bw, bx, by, bz = b
    return (aw*bw - ax*bx - ay*by - az*bz,
            aw*bx + ax*bw + ay*bz - az*by,
            aw*by - ax*bz + ay*bw + az*bx,
            aw*bz + ax*by - ay*bx + az*bw)


def qconj(q):
    return (q[0], -q[1], -q[2], -q[3])


def qnorm(q):
    n = math.sqrt(sum(c*c for c in q)) or 1.0
    return tuple(c/n for c in q)


def qrot(q, v):
    """Rotate vector v by unit quaternion q (w,x,y,z)."""
    p = qmul(qmul(q, (0.0, *v)), qconj(q))
    return p[1], p[2], p[3]


def read_poses(path):
    rows = []
    lines = [l.strip() for l in pathlib.Path(path).read_text().splitlines()]
    header = "\n".join(l for l in lines if l.startswith("#"))
    body = [l for l in lines if l and not l.startswith("#")]
    if "IMAGE_ID" in header and "FRAME_ID" not in header:       # classic images.txt: 2 lines per image
        body = body[::2]
        kind = "images.txt"
    else:
        kind = "frames.txt"
    for l in body:
        t = l.split()
        try:
            if kind == "frames.txt":       # FRAME_ID RIG_ID QW QX QY QZ TX TY TZ ...
                fid = int(t[0]); q = tuple(map(float, t[2:6])); tr = tuple(map(float, t[6:9]))
            else:                          # IMAGE_ID QW QX QY QZ TX TY TZ ...
                fid = int(t[0]); q = tuple(map(float, t[1:5])); tr = tuple(map(float, t[5:8]))
        except (ValueError, IndexError):
            print("skipping unreadable line:", l[:60], file=sys.stderr)
            continue
        rows.append((fid, qnorm(q), tr))
    rows.sort(key=lambda r: r[0])
    return kind, rows


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("input")
    ap.add_argument("-o", "--output")
    ap.add_argument("--fps", type=float, default=None, help="timestamp = frame_number / fps (default: frame number)")
    ap.add_argument("--opengl", action="store_true", help="output OpenGL camera axes (looks down -Z) instead of COLMAP's (+Z)")
    a = ap.parse_args()

    kind, rows = read_poses(a.input)
    if not rows:
        sys.exit("No poses found in " + a.input)
    out = pathlib.Path(a.output) if a.output else pathlib.Path(a.input).with_name(pathlib.Path(a.input).stem + "_tum.txt")

    flip = (0.0, 1.0, 0.0, 0.0)   # 180 deg about the camera X axis: (x,y,z) -> (x,-y,-z)
    lines = ["# timestamp tx ty tz qx qy qz qw   (camera-to-world, converted from COLMAP %s)" % kind]
    for fid, q, t in rows:
        qwc = qconj(q)                                   # world<-camera rotation
        c = qrot(qwc, t); c = (-c[0], -c[1], -c[2])      # camera centre in world: -R^T t
        if a.opengl:
            qwc = qnorm(qmul(qwc, flip))
        ts = fid / a.fps if a.fps else fid
        w, x, y, z = qwc
        lines.append("%s %.9f %.9f %.9f %.9f %.9f %.9f %.9f" % (("%.6f" % ts) if a.fps else ts, c[0], c[1], c[2], x, y, z, w))
    out.write_text("\n".join(lines) + "\n")
    print("Read %d poses from %s (%s) -> %s" % (len(rows), a.input, kind, out))


if __name__ == "__main__":
    main()
