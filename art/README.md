# Chess pieces

`build_pieces.py` models the whole set in Blender 5.3 and renders `public/pieces/*.webp`.

    Blender -b --python art/build_pieces.py
    Blender -b --python art/build_pieces.py -- --only wn --size 900 --out /tmp/preview
    Blender -b --python art/build_pieces.py -- --blend kings-desk-pieces.blend
