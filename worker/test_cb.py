import urllib.request
import json
import re

try:
    req = urllib.request.Request("https://chaturbate.com/api/public/affiliates/onlinerooms/?format=json&wm=GRlyV&client_ip=request_ip&limit=1", headers={'User-Agent': 'Mozilla/5.0'})
    res = urllib.request.urlopen(req).read().decode()
    data = json.loads(res)
    model = data[0]['username'] if isinstance(data, list) else data['results'][0]['username']
    print(model)
except Exception as e:
    print("Error:", e)
