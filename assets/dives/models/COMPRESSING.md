# How to compress glb models in Ubuntu 24.04 

## Install Node 22

```
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
source ~/.bashrc
nvm install 22
node -v                                   # should print v22.x

npm install -g @gltf-transform/cli        # no sudo needed with nvm
gltf-transform --version
```

## Run commands from glb folder 

```
cd ~/projects/AlePuglisi.github.io/assets/dives/models/thao_wreck
ls -lh /tmp/thao_original.glb             # the backup copy is already there

gltf-transform inspect scene_texture.glb

gltf-transform optimize scene_texture.glb thao_small.glb \
  --compress draco \
  --texture-compress webp --texture-size 4096 \
  --simplify true --simplify-ratio 0.3 --simplify-error 0.001

ls -lh thao_small.glb
```

## Optimize 
```
gltf-transform resize scene_texture.glb step1.glb --width 4096 --height 4096
gltf-transform optimize step1.glb thao_small.glb --compress draco --texture-compress webp --simplify true --simplify-ratio 0.3 --simplify-error 0.001
rm step1.glb
```