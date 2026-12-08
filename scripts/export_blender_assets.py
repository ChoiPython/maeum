"""편집한 .blend를 다시 모델링하지 않고 웹용 GLB로 내보내는 Blender 스크립트."""
from pathlib import Path
import hashlib
import json
import bpy
import bmesh
from mathutils import Matrix, Vector

ASSET_IDS = ('tree-canopy','tree-pine','flower-patch','rock-cluster',
             'garden-bench','floating-leaf','garden-lantern','garden-visitor')

def visitor_joints(parts, collection, meshes):
    """Give the editable visitor's limbs rigid hinges without changing its source meshes."""
    groups = {'Body': []}
    pivots = {'Body': Vector((0, 0, 0))}
    children = {}

    def cut_at_joint(mesh, z, remove_above):
        editable = bmesh.new()
        try:
            editable.from_mesh(mesh)
            cut = bmesh.ops.bisect_plane(editable, geom=[*editable.verts, *editable.edges, *editable.faces],
                plane_co=(0, 0, z), plane_no=(0, 0, 1), dist=1e-6,
                clear_outer=remove_above, clear_inner=not remove_above)
            border = [edge for edge in cut['geom_cut'] if isinstance(edge, bmesh.types.BMEdge) and edge.is_boundary]
            bmesh.ops.holes_fill(editable, edges=border)
            editable.normal_update()
            editable.to_mesh(mesh)
        finally:
            editable.free()

    for part in parts:
        name = part.name
        side = 'L' if part.matrix_world.translation.x > 0 else 'R'
        if name.startswith(('Visitor_Arm_', 'Visitor_Leg_')):
            is_arm = name.startswith('Visitor_Arm_')
            upper = ('Shoulder' if is_arm else 'Hip') + side
            lower = ('Elbow' if is_arm else 'Knee') + side
            z_min = min(vertex.co.z for vertex in part.data.vertices)
            z_max = max(vertex.co.z for vertex in part.data.vertices)
            middle = (z_min + z_max) / 2
            ends = [part.matrix_world @ Vector((0, 0, z)) for z in (z_min, z_max)]
            pivots[upper] = max(ends, key=lambda point: point.z)
            pivots[lower] = part.matrix_world @ Vector((0, 0, middle))
            children[lower] = upper
            other = part.copy()
            other.data = part.data.copy()
            collection.objects.link(other)
            meshes.append(other.data)
            proximal_at_low_z = ends[0].z > ends[1].z
            cut_at_joint(part.data, middle, proximal_at_low_z)
            cut_at_joint(other.data, middle, not proximal_at_low_z)
            groups.setdefault(upper, []).append(part)
            groups.setdefault(lower, []).append(other)
        elif name.startswith(('Visitor_Hand_', 'Visitor_Shoe_')):
            joint = ('Elbow' if name.startswith('Visitor_Hand_') else 'Knee') + side
            groups.setdefault(joint, []).append(part)
        else:
            groups['Body'].append(part)

    joints = {}
    for name, pieces in groups.items():
        origin = Matrix.Translation(pivots[name])
        for piece in pieces:
            piece.data.transform(origin.inverted() @ piece.matrix_world)
            piece.matrix_world = origin
        bpy.context.view_layer.update()
        bpy.ops.object.select_all(action='DESELECT')
        for piece in pieces:
            piece.select_set(True)
        joint = pieces[0]
        bpy.context.view_layer.objects.active = joint
        if len(pieces) > 1:
            bpy.ops.object.join()
        joint.name = 'Visitor' + name
        joints[name] = joint
    for child, parent in children.items():
        joints[child].parent = joints[parent]
        joints[child].matrix_basis = Matrix.Translation(pivots[child] - pivots[parent])
    return list(joints.values())

def export_assets(assets, project_root):
    source = project_root/'asset-sources'/'blender'
    export = project_root/'apps'/'client'/'public'/'assets'/'models'/'blender'
    source_file = source/'maeum-garden.blend'
    export.mkdir(parents=True,exist_ok=True)
    manifest = {'schemaVersion':1,'generator':'Blender bpy','blenderVersion':bpy.app.version_string,
        'source':'asset-sources/blender/maeum-garden.blend',
        'sourceSha256':hashlib.sha256(source_file.read_bytes()).hexdigest(),
        'units':'meter','runtimeUpAxis':'Y','assets':[]}
    for root in assets:
        original_location=root.location.copy()
        root.location=(0,0,0)
        bpy.context.view_layer.update()
        originals=[obj for obj in root.children_recursive if obj.type=='MESH']
        temporary=bpy.data.collections.new('_RuntimeExport')
        bpy.context.scene.collection.children.link(temporary)
        temporary_meshes=[]
        try:
            # 모디파이어를 평가한 복사본을 사용하고 편집 원본은 보존합니다.
            depsgraph=bpy.context.evaluated_depsgraph_get()
            duplicates=[]
            points=[]
            triangles=0
            for obj in originals:
                evaluated=obj.evaluated_get(depsgraph)
                mesh=bpy.data.meshes.new_from_object(evaluated,depsgraph=depsgraph)
                duplicate=bpy.data.objects.new(obj.name+'_Export',mesh)
                duplicate.matrix_world=obj.matrix_world.copy()
                temporary.objects.link(duplicate)
                duplicates.append(duplicate);temporary_meshes.append(mesh)
                points.extend(duplicate.matrix_world @ vertex.co for vertex in mesh.vertices)
                mesh.calc_loop_triangles();triangles+=len(mesh.loop_triangles)
            if not duplicates: raise RuntimeError(f'메시가 없는 모델: {root.name}')
            dimensions=[round(max(p[i] for p in points)-min(p[i] for p in points),4) for i in range(3)]
            bpy.ops.object.select_all(action='DESELECT')
            if root.name == 'garden-visitor':
                runtime = visitor_joints(duplicates, temporary, temporary_meshes)
                bpy.ops.object.select_all(action='DESELECT')
                for obj in runtime: obj.select_set(True)
            else:
                for obj in duplicates: obj.select_set(True)
                bpy.context.view_layer.objects.active=duplicates[0]
                bpy.ops.object.join()
                joined = bpy.context.view_layer.objects.active
                joined.name = root.name + '-runtime'
                runtime = [joined]
            filepath=export/(root.name+'.glb')
            bpy.ops.export_scene.gltf(filepath=str(filepath),export_format='GLB',use_selection=True,
                export_yup=True,export_apply=True,export_animations=False,export_cameras=False,export_lights=False)
            manifest['assets'].append({'id':root.name,'file':filepath.name,'bytes':filepath.stat().st_size,
                'sourceMeshCount':len(originals),'runtimeMeshCount':len(runtime),'triangles':triangles,
                'blenderDimensionsXYZ':dimensions})
        finally:
            for obj in list(temporary.objects): bpy.data.objects.remove(obj,do_unlink=True)
            bpy.data.collections.remove(temporary)
            for mesh in temporary_meshes:
                if mesh.users==0: bpy.data.meshes.remove(mesh)
            root.location=original_location
    text=json.dumps(manifest,ensure_ascii=False,indent=2)+'\n'
    (export/'manifest.json').write_text(text,encoding='utf-8')
    (source/'manifest.json').write_text(text,encoding='utf-8')
    return manifest

if __name__=='__main__':
    project_root=Path(__file__).resolve().parents[1]
    expected=(project_root/'asset-sources/blender/maeum-garden.blend').resolve()
    if Path(bpy.data.filepath).resolve()!=expected:
        raise RuntimeError('저장한 maeum-garden.blend를 열고 실행해주세요.')
    assets=[bpy.data.objects.get(name) for name in ASSET_IDS]
    if any(root is None for root in assets): raise RuntimeError('모델 루트 이름 8개를 유지해주세요.')
    print('MAEUM_EXPORT_COMPLETE '+json.dumps(export_assets(assets,project_root),ensure_ascii=False))
