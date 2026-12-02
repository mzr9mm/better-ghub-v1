# The desk of the 3D scene: smoked oak parquet in a basket weave, built from scratch with
# geometry nodes and baked into one seamless tile for the app.
#
#   blender -b --factory-startup --python tools/desk/make_desk.py
#
# Writes app/ui/public/desk/desk_color.jpg (colour with the gaps' shadow) and desk_normal.png
# (bevels and grain relief). The tile is TILE metres square; the app repeats it.
# Everything here is our own work, so the output is in the public repo.
import bpy, math, os, sys
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'app', 'ui', 'public', 'desk')
RES = int(os.environ.get('DESK_RES', 2048))
TILE, N = 0.48, 4                 # tile size, cells across: cells alternate direction
CELL = TILE / N
PLANKS = 3                        # planks per cell
GAP, H = 0.0007, 0.006            # joint width, plank thickness

for o in list(bpy.data.objects): bpy.data.objects.remove(o)
sc = bpy.context.scene

# ---- geometry nodes: cells on a grid, three planks each, every other cell turned 90 degrees ----
ng = bpy.data.node_groups.new('Parquet', 'GeometryNodeTree')
ng.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
ng.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
N_ = ng.nodes; L = ng.links.new
def node(t, **inputs):
    n = N_.new(t)
    for k, v in inputs.items():
        n.inputs[k].default_value = v
    return n
gout = N_.new('NodeGroupOutput')

grid = node('GeometryNodeMeshGrid', **{'Size X': TILE - CELL, 'Size Y': TILE - CELL, 'Vertices X': N, 'Vertices Y': N})
pts = N_.new('GeometryNodeMeshToPoints'); L(grid.outputs['Mesh'], pts.inputs['Mesh'])
# Parity of the cell: (index + row) mod 2, a checkerboard.
idx = N_.new('GeometryNodeInputIndex')
row = node('ShaderNodeMath'); row.operation = 'FLOOR'
div = node('ShaderNodeMath'); div.operation = 'DIVIDE'; div.inputs[1].default_value = N
L(idx.outputs[0], div.inputs[0]); L(div.outputs[0], row.inputs[0])
add = node('ShaderNodeMath'); add.operation = 'ADD'; L(idx.outputs[0], add.inputs[0]); L(row.outputs[0], add.inputs[1])
par = node('ShaderNodeMath'); par.operation = 'MODULO'; par.inputs[1].default_value = 2; L(add.outputs[0], par.inputs[0])
ang = node('ShaderNodeMath'); ang.operation = 'MULTIPLY'; ang.inputs[1].default_value = math.pi / 2; L(par.outputs[0], ang.inputs[0])
eul = N_.new('ShaderNodeCombineXYZ'); L(ang.outputs[0], eul.inputs['Z'])

# One cell: planks side by side along y.
line = N_.new('GeometryNodeMeshLine'); line.inputs['Count'].default_value = PLANKS
line.inputs['Start Location'].default_value = (0, -CELL / PLANKS * (PLANKS - 1) / 2, H / 2)
line.inputs['Offset'].default_value = (0, CELL / PLANKS, 0)
cube = N_.new('GeometryNodeMeshCube'); cube.inputs['Size'].default_value = (CELL - GAP, CELL / PLANKS - GAP, H)
for k in ('Vertices X', 'Vertices Y'): cube.inputs[k].default_value = 2
cell = N_.new('GeometryNodeInstanceOnPoints'); L(line.outputs[0], cell.inputs['Points']); L(cube.outputs[0], cell.inputs['Instance'])
cellR = N_.new('GeometryNodeRealizeInstances'); L(cell.outputs[0], cellR.inputs[0])

place = N_.new('GeometryNodeInstanceOnPoints'); L(pts.outputs[0], place.inputs['Points']); L(cellR.outputs[0], place.inputs['Instance'])
try:
    e2r = N_.new('FunctionNodeEulerToRotation'); L(eul.outputs[0], e2r.inputs[0]); L(e2r.outputs[0], place.inputs['Rotation'])
except Exception:
    L(eul.outputs[0], place.inputs['Rotation'])
# Direction of the grain, kept for the material.
sdir = N_.new('GeometryNodeStoreNamedAttribute'); sdir.data_type = 'FLOAT'; sdir.domain = 'INSTANCE'; sdir.inputs['Name'].default_value = 'dir'
L(place.outputs[0], sdir.inputs['Geometry']); L(par.outputs[0], sdir.inputs['Value'])
real = N_.new('GeometryNodeRealizeInstances'); L(sdir.outputs[0], real.inputs[0])
# A random tone per plank: each plank is one mesh island.
isl = N_.new('GeometryNodeInputMeshIsland')
rnd = N_.new('FunctionNodeRandomValue'); rnd.data_type = 'FLOAT'; L(isl.outputs['Island Index'], rnd.inputs['ID']); rnd.inputs['Seed'].default_value = 7
stone = N_.new('GeometryNodeStoreNamedAttribute'); stone.data_type = 'FLOAT'; stone.inputs['Name'].default_value = 'tone'
L(real.outputs[0], stone.inputs['Geometry']); L(rnd.outputs[0], stone.inputs['Value'])
smat = N_.new('GeometryNodeSetMaterial'); L(stone.outputs[0], smat.inputs['Geometry'])
# The floor of the joints, dark.
base = node('GeometryNodeMeshGrid', **{'Size X': TILE, 'Size Y': TILE, 'Vertices X': 2, 'Vertices Y': 2})
bmat = N_.new('GeometryNodeSetMaterial'); L(base.outputs['Mesh'], bmat.inputs['Geometry'])
join = N_.new('GeometryNodeJoinGeometry'); L(smat.outputs[0], join.inputs[0]); L(bmat.outputs[0], join.inputs[0])
L(join.outputs[0], gout.inputs[0])

# ---- materials ----
def shader(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    return m, m.node_tree.nodes, m.node_tree.links.new, next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
oak, n, l, bsdf = shader('SmokedOak')
attr = lambda nm: (lambda a: (setattr(a, 'attribute_name', nm), a)[1])(n.new('ShaderNodeAttribute'))
dirA, toneA = attr('dir'), attr('tone')
pos = n.new('ShaderNodeNewGeometry')
sep = n.new('ShaderNodeSeparateXYZ'); l(pos.outputs['Position'], sep.inputs[0])
# Grain coordinates: along the plank, across it, and the tone as a seed, so no two planks match.
along = n.new('ShaderNodeMix'); along.data_type = 'FLOAT'; l(dirA.outputs['Fac'], along.inputs['Factor']); l(sep.outputs['X'], along.inputs['A']); l(sep.outputs['Y'], along.inputs['B'])
across = n.new('ShaderNodeMix'); across.data_type = 'FLOAT'; l(dirA.outputs['Fac'], across.inputs['Factor']); l(sep.outputs['Y'], across.inputs['A']); l(sep.outputs['X'], across.inputs['B'])
seed = n.new('ShaderNodeMath'); seed.operation = 'MULTIPLY'; seed.inputs[1].default_value = 37.0; l(toneA.outputs['Fac'], seed.inputs[0])
co = n.new('ShaderNodeCombineXYZ'); l(along.outputs['Result'], co.inputs['X']); l(across.outputs['Result'], co.inputs['Y']); l(seed.outputs[0], co.inputs['Z'])
sq = n.new('ShaderNodeMapping'); sq.inputs['Scale'].default_value = (1.6, 20, 1); l(co.outputs[0], sq.inputs['Vector'])
noise = n.new('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value = 3.0; noise.inputs['Detail'].default_value = 8; noise.inputs['Distortion'].default_value = 0.6
l(sq.outputs[0], noise.inputs['Vector'])
wave = n.new('ShaderNodeTexWave'); wave.wave_type = 'BANDS'; wave.bands_direction = 'Y'; wave.inputs['Scale'].default_value = 1.4
wave.inputs['Distortion'].default_value = 14; wave.inputs['Detail'].default_value = 6; wave.inputs['Detail Scale'].default_value = 1.2
l(sq.outputs[0], wave.inputs['Vector'])
grain = n.new('ShaderNodeMix'); grain.data_type = 'FLOAT'; grain.inputs['Factor'].default_value = 0.45; l(wave.outputs['Fac'], grain.inputs['A']); l(noise.outputs['Fac'], grain.inputs['B'])
ramp = n.new('ShaderNodeValToRGB'); l(grain.outputs['Result'], ramp.inputs[0])
cr = ramp.color_ramp; cr.elements[0].position = 0.2; cr.elements[0].color = (0.03, 0.016, 0.008, 1); cr.elements[1].position = 0.85; cr.elements[1].color = (0.2, 0.115, 0.058, 1)
# Tone: some planks a shade lighter, some darker.
tone = n.new('ShaderNodeMapRange'); tone.inputs['To Min'].default_value = 0.6; tone.inputs['To Max'].default_value = 1.4; l(toneA.outputs['Fac'], tone.inputs['Value'])
mul = n.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1
l(ramp.outputs['Color'], mul.inputs['A']); l(tone.outputs['Result'], mul.inputs['B'])
l(mul.outputs['Result'], bsdf.inputs['Base Color']); bsdf.inputs['Roughness'].default_value = 0.85
# Open pores: a fine bump along the grain.
bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.25; bump.inputs['Distance'].default_value = 0.0004
l(wave.outputs['Fac'], bump.inputs['Height']); l(bump.outputs['Normal'], bsdf.inputs['Normal'])
joint, n2, l2, b2 = shader('Joint'); b2.inputs['Base Color'].default_value = (0.008, 0.005, 0.003, 1); b2.inputs['Roughness'].default_value = 1
smat.inputs['Material'].default_value = oak; bmat.inputs['Material'].default_value = joint

# ---- objects: the built parquet (high) and a flat tile to bake onto (low) ----
mesh = bpy.data.meshes.new('ParquetSrc'); hi = bpy.data.objects.new('Parquet', mesh); sc.collection.objects.link(hi)
hi.data.materials.append(oak); hi.data.materials.append(joint)
gn = hi.modifiers.new('Parquet', 'NODES'); gn.node_group = ng
bev = hi.modifiers.new('Bevel', 'BEVEL'); bev.width = 0.0009; bev.segments = 3; bev.limit_method = 'ANGLE'
bpy.ops.mesh.primitive_plane_add(size=TILE, location=(0, 0, H + 0.0001)); lo = bpy.context.active_object; lo.name = 'Tile'
img = lambda nm, data: bpy.data.images.new(nm, RES, RES, float_buffer=True, is_data=data)
bakemat, nb, lb, _ = shader('Bake'); lo.data.materials.append(bakemat)
tex = nb.new('ShaderNodeTexImage'); nb.active = tex

sc.render.engine = 'CYCLES'
try:
    sc.cycles.device = 'GPU'; prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'OPTIX'; prefs.get_devices(); [setattr(d, 'use', True) for d in prefs.devices]
except Exception as e: print('GPU off:', e)
sc.render.bake.use_selected_to_active = True; sc.render.bake.cage_extrusion = 0.02; sc.render.bake.margin = 0
bpy.ops.object.select_all(action='DESELECT'); hi.select_set(True); lo.select_set(True); bpy.context.view_layer.objects.active = lo

def bake(kind, name, data, samples, **kw):
    im = img(name, data); tex.image = im; sc.cycles.samples = samples
    bpy.ops.object.bake(type=kind, **kw); print('baked', kind, flush=True)
    return np.array(im.pixels[:], dtype=np.float32).reshape(RES, RES, 4)

col = bake('DIFFUSE', 'col', False, 1, pass_filter={'COLOR'})
ao = bake('AO', 'ao', True, 64)
nor = bake('NORMAL', 'nor', True, 4)

os.makedirs(OUT, exist_ok=True)
def save(px, path, fmt, srgb):
    im = bpy.data.images.new(os.path.basename(path), RES, RES, alpha=False)
    im.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
    im.pixels[:] = np.clip(px, 0, 1).ravel()
    im.filepath_raw = path; im.file_format = fmt
    sc.render.image_settings.quality = 92
    im.save(); print('wrote', path)
c = col.copy(); c[..., :3] *= (0.35 + 0.65 * ao[..., :1])        # the gaps' shadow, kept soft on top
c[..., :3] = np.where(c[..., :3] <= 0.0031308, c[..., :3] * 12.92, 1.055 * np.power(np.maximum(c[..., :3], 0), 1 / 2.4) - 0.055)   # byte images hold sRGB
save(c, os.path.join(OUT, 'desk_color.jpg'), 'JPEG', True)
save(nor, os.path.join(OUT, 'desk_normal.png'), 'PNG', False)
if '--keep' in sys.argv: bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, '..', '..', '..', '..', '3d', 'work', 'desk.blend'))
