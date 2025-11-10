#!/usr/bin/env python3
import os, sys, sqlite3, json, logging
from pathlib import Path
import librosa, mutagen, musicbrainzngs as mb
from essentia.standard import MonoLoader, KeyExtractor, Danceability, Energy
import pyacoustid as acoustid

from fastapi import FastAPI
from pydantic import BaseModel
import uvicorn

app = FastAPI(title="Analyzer")
MUSIC_DIR = sys.argv[1] if len(sys.argv) > 1 else '/music'
DB_FILE   = os.getenv('DB_FILE', 'radio.db')

class Resp(BaseModel):
    msg: str
    code: int
    
@app.post("/scan", response_model=Resp)
def scan():
    # lanza el scanner que ya tienes
    proc = subprocess.run(
        ["python3", "/app/analyze_dir.py", MUSIC_DIR],
        capture_output=True,
        text=True
    )
    
    db = sqlite3.connect(DB_FILE, isolation_level=None)
    db.execute('''INSERT OR IGNORE INTO config(key,value) VALUES('scan_running','1')''')

    mb.set_useragent('radio-station','1.0','')

    for root, _, files in os.walk(MUSIC_DIR):
        for name in files:
            if not name.lower().endswith(('.mp3','.flac')): continue
            path = Path(root) / name
            if db.execute('SELECT 1 FROM tracks WHERE path=?',(str(path),)).fetchone(): continue
            print('[SCAN]', path)
            try:
                audio   = MonoLoader(filename=str(path), sampleRate=22050)()
                mf      = mutagen.File(path)
                bpm,_   = librosa.beat.beat_track(y=audio, sr=22050)
                key,scale,_ = KeyExtractor()(audio)
                dance   = Danceability()(audio)
                energy  = Energy()(audio)
                fprint = acoustid.fingerprint_file(str(path))[0]
                db.execute('''INSERT INTO tracks(path,title,artist,album,year,genre,bpm,key,energy,danceability,duration,fingerprint)
                              VALUES(?,?,?,?,?,?,?,?,?,?,?,?)''',
                           (str(path), mf.get('TIT2',[''])[0], mf.get('TPE1',[''])[0],
                            mf.get('TALB',[''])[0], mf.get('TDRC',[''])[0], mf.get('TCON',[''])[0],
                            int(bpm), key+scale, float(energy), float(dance),
                            int(mf.info.length), fprint))
            except Exception as e:
                return {"msg": "Scanner failed", "code": str(e)}
    db.execute('UPDATE config SET value=0 WHERE key=''scan_running''')
    return {"msg": "Scan finished", "code": 0}

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=5000)