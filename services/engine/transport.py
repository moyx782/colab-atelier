def remote(name, token, data=b'', **headers):
    for i in range(3):
        try:
            r = http().post(API+name, data=data, headers={'User-Agent':'Shiguang/1.0','Authorization':'Bearer '+token, **headers},
                              allow_redirects=False, timeout=(8,45))
            if r.status_code == 200:
                return r.json()
            if r.status_code not in (429,502,503,504):
                raise ValueError('gallery HTTP '+str(r.status_code))
        except requests.RequestException:
            pass
        if i<2:time.sleep(3+i*3)
    raise TimeoutError(name)
