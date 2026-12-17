def draw(job,stop):
    job['name']=job['id']+'_'+str(job['idx'])
    graph=build_prompt_graph(job)
    if job.get('ref') or job.get('ref_ready'):
        name=job['id']+'.jpg'
        if not job.get('ref_ready'):
            (ROOT/'input'/name).write_bytes(base64.b64decode(job.pop('ref'),validate=True))
            job['ref_ready']=True
        graph['30']={'class_type':'LoadImage','inputs':{'image':name}}
        graph['31']={'class_type':'ImageScale','inputs':{'image':['30',0],'upscale_method':'lanczos','width':job['width'],'height':job['height'],'crop':'center'}}
        graph['7']={'class_type':'VAEEncode','inputs':{'pixels':['31',0],'vae':['6',0]}}
        graph['11']['inputs']['denoise']=0.76
    r=http().post(LOCAL+'/prompt',json={'prompt':graph},timeout=35)
    if not r.ok:
        event('graph rejected',r.status_code,list(r.json().get('node_errors',{})))
        r.raise_for_status()
    pid=r.json()['prompt_id']
    for _ in range(300):
        if stop.wait(2):
            raise RuntimeError('cancelled')
        record=http().get(LOCAL+'/history/'+pid,timeout=12).json().get(pid)
        if not record:
            continue
        if record['status']['status_str']=='error':
            raise RuntimeError('comfy execution')
        image=record['outputs']['13']['images'][0]
        path=(ROOT/'output'/image['subfolder']/image['filename']).resolve()
        if not path.is_relative_to((ROOT/'output').resolve()):
            raise ValueError()
        return path
    raise TimeoutError('render')
