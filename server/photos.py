"""Private images for shared item updates and replies. The board only contains IDs."""
import base64
import binascii
from contextlib import contextmanager
from hashlib import sha256
from io import BytesIO
from pathlib import Path
import shutil
import tempfile
from zipfile import ZipFile

from PIL import Image
from records import Problem, check

MAX_IMAGE = 1024 * 1024
MAX_POST = 6 * 1024 * 1024
MAX_STORE = 1024 * 1024 * 1024
RESERVE = 512 * 1024 * 1024
Image.MAX_IMAGE_PIXELS = 2048 ** 2


def normalized(value):
    # Browsers resize and convert to JPEG. Never trust the extension, MIME or client dimensions.
    check(isinstance(value,str) and 0 < len(value) <= 4*((MAX_IMAGE+2)//3),400,'image')
    try:
        raw = base64.b64decode(value, validate=True)
        check(len(raw)<=MAX_IMAGE and raw.endswith(b'\xff\xd9'),400,'image')
        with Image.open(BytesIO(raw),formats=['JPEG']) as src:
            check(max(src.size)<=2048 and src.mode in ('RGB','L'),400,'image')
            src.load()
            im=src.convert('RGB')
        im.info.clear()
        full,small=BytesIO(),BytesIO()
        im.save(full,format='JPEG',quality=90)
        im.thumbnail((240,240),Image.Resampling.LANCZOS)
        im.save(small,format='JPEG',quality=82)
        return full.getvalue(),small.getvalue()
    except (ValueError,TypeError,OverflowError,SyntaxError,OSError,binascii.Error,Image.DecompressionBombError) as exc:
        raise Problem(400,'image') from exc


def prepare(values):
    check(isinstance(values,list) and len(values)<=4,400,'image')
    files={}
    for value in values:
        full,small=normalized(value)
        key=sha256(full).hexdigest()
        check(key not in files,400,'image')
        files[key]=(full,small)
    return files


def referenced(board):
    return {key for item in board['issues'] for event in item['events'] for key in event.get('images',[])}


class Photos:
    def __init__(self,directory,board,write):
        self.path = Path(directory)/'photos'
        self.ids = referenced(board)
        self.write = write
        self.used = sum(p.stat().st_size for p in self.path.glob('*.jpg'))

    def read(self,key,thumbnail):
        check(key in self.ids,404,'missing')
        file=self.path/(key+('.thumb.jpg' if thumbnail else '.jpg'))
        check(file.is_file(),404,'missing')
        return file.read_bytes()

    @contextmanager
    def store(self,files):
        # Called under the workspace lock after validating the entire proposed record.
        if not files:
            yield
            return
        self.path.mkdir(mode=0o700,exist_ok=True)
        additions={}
        for key,parts in files.items():
            for ext,raw in zip(('.jpg','.thumb.jpg'),parts):
                path=self.path/(key+ext)
                if not path.exists():
                    additions[path]=raw
        n=sum(map(len,additions.values()))
        check(self.used+n<=MAX_STORE and shutil.disk_usage(self.path).free>=RESERVE+n,413,'photo_capacity')
        created=[]
        try:
            for file,raw in additions.items():
                self.write(file,raw)
                created.append(file)
            yield
        except Exception:
            # Only discard files freshly created for this failed commit.
            for path in created:
                if path.name.split('.')[0] not in self.ids:
                    path.unlink(missing_ok=True)
            raise
        self.ids.update(files)
        self.used+=n

    def archive(self,board,encoded):
        # An immutable board snapshot and the referenced JPEGs, without account data.
        ids=referenced(board)
        check(shutil.disk_usage(self.path.parent).free>self.used+RESERVE,413,'photo_capacity')
        output=tempfile.TemporaryFile(dir=self.path.parent)
        try:
            with ZipFile(output,'w') as z:
                z.writestr('board.json',encoded)
                for key in sorted(ids):
                    for ext in ('.jpg','.thumb.jpg'):
                        name=key+ext
                        z.write(self.path/name,'photos/'+name)
            output.seek(0)
            return output
        except Exception:
            output.close()
            raise
