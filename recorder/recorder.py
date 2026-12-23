#!/usr/bin/env python
# -*- coding: utf-8 -*-
# encoding=utf8
# ChaturbateRecorder.py
# Autor: Damianonymous
# https://github.com/Damianonymous/ChaturbateRecorder

import os
import sys
import time
import json
import threading
import subprocess
import datetime
import shutil
import urllib.request
import urllib.error
import socket

socket.setdefaulttimeout(30)

class Modelo(threading.Thread):
    def __init__(self, modelo, room, directory, config):
        threading.Thread.__init__(self)
        self.modelo = modelo
        self.room = room
        self.directory = directory
        self.config = config
        self.stoprequest = threading.Event()
        self.filename = None
        self.fullpath = None

    def join(self, timeout=None):
        self.stoprequest.set()
        super(Modelo, self).join(timeout)

    def run(self):
        while not self.stoprequest.isSet():
            try:
                apiurl = "https://chaturbate.com/api/chatvideocontext/%s/" % self.modelo
                print("Checking %s..." % self.modelo)
                api = json.loads(urllib.request.urlopen(apiurl).read().decode('utf8'))
                if api['hls_source'] != False:
                    self.filename = "%s_%s.mp4" % (
                        datetime.datetime.now().strftime("%Y%m%d_%H%M%S"),
                        self.modelo
                    )
                    self.fullpath = os.path.join(self.directory, self.modelo, self.filename)
                    print("Recording %s to %s..." % (self.modelo, self.fullpath))
                    livestreamer = subprocess.Popen([
                        "livestreamer",
                        api['hls_source'],
                        self.config['quality'],
                        "-o", self.fullpath
                    ], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
                    livestreamer.wait()
                    if os.path.isfile(self.fullpath):
                        filesize = os.path.getsize(self.fullpath)
                        print("%s recorded (%d bytes)" % (self.fullpath, filesize))
                        if filesize > 1024:
                            if self.config['postprocess']:
                                print("Postprocessing %s..." % self.fullpath)
                                postprocesscmd = self.config['postprocess'].replace('{input}', self.fullpath)
                                postprocesscmd = postprocesscmd.replace('{output}', self.fullpath)
                                subprocess.call(postprocesscmd, shell=True)
                        else:
                            print("Deleting %s (too small)" % self.fullpath)
                            os.unlink(self.fullpath)
                    else:
                        print("Recording %s failed" % self.modelo)
                else:
                    print("%s offline" % self.modelo)
            except urllib.error.URLError:
                print("API Error for %s" % self.modelo)
            except Exception as e:
                print("Exception for %s: %s" % (self.modelo, str(e)))

            if self.stoprequest.isSet():
                break

            time.sleep(self.config['check'])

class AddModelsThread(threading.Thread):
    def __init__(self, config):
        threading.Thread.__init__(self)
        self.config = config
        self.modelos = []
        self.stoprequest = threading.Event()
        self.directory = os.path.join(config['directory'], 'All')
        if not os.path.exists(self.directory):
            os.makedirs(self.directory)

    def join(self, timeout=None):
        self.stoprequest.set()
        super(AddModelsThread, self).join(timeout)

    def addmodelo(self, modelo):
        room = os.path.join(self.directory, modelo)
        if not os.path.exists(room):
            os.makedirs(room)
        if modelo not in [t.modelo for t in self.modelos]:
            t = Modelo(modelo, room, self.directory, self.config)
            t.start()
            self.modelos.append(t)
            print("Added %s" % modelo)

    def run(self):
        while not self.stoprequest.isSet():
            try:
                wanted = [l.strip() for l in open(self.config['wanted'], 'r').readlines() if l.strip()]
                for modelo in wanted:
                    self.addmodelo(modelo)
            except IOError:
                print("Wanted file not found: %s" % self.config['wanted'])
            time.sleep(self.config['interval'])

class CleaningThread(threading.Thread):
    def __init__(self, addmodels):
        threading.Thread.__init__(self)
        self.addmodels = addmodels
        self.stoprequest = threading.Event()

    def join(self, timeout=None):
        self.stoprequest.set()
        super(CleaningThread, self).join(timeout)

    def run(self):
        while not self.stoprequest.isSet():
            for thread in self.addmodels.modelos[:]:
                if not thread.isAlive():
                    print("Removing dead thread %s" % thread.modelo)
                    self.addmodels.modelos.remove(thread)
            time.sleep(10)

if __name__ == '__main__':
    configfile = os.path.join(os.path.dirname(os.path.realpath(__file__)), 'config.conf')
    print("Loading config from %s..." % configfile)
    config = {}
    for line in open(configfile, 'r').readlines():
        if line.strip() and not line.startswith('#'):
            key, value = line.strip().split('=', 1)
            config[key.strip()] = value.strip()
    print("Config loaded")
    print("Wanted file: %s" % config['wanted'])
    print("Directory: %s" % config['directory'])
    print("Quality: %s" % config['quality'])
    print("Check interval: %s" % config['check'])
    print("Add interval: %s" % config['interval'])
    print("Postprocess: %s" % config['postprocess'])
    addmodels = AddModelsThread(config)
    addmodels.start()
    cleaning = CleaningThread(addmodels)
    cleaning.start()
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        print("\nStopping...")
        addmodels.join()
        cleaning.join()
