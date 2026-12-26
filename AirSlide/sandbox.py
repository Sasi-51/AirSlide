#!/usr/bin/env python3
# usage: sandbox.py WORKDIR command...  Confines the command, or fails without running it.
import ctypes as C, os, platform, struct, sys
libc = C.CDLL(None, use_errno=True); libc.syscall.restype = C.c_long
def check(r):
    if r < 0: raise OSError(C.get_errno(), 'sandbox could not be applied')
    return r
work, cmd = sys.argv[1], sys.argv[2:]
arch, sock = {'x86_64': (0xC000003E, 41), 'aarch64': (0xC00000B7, 198)}[platform.machine()]
# Filesystem (Landlock): system files read-only, only the job folder writable
abi = check(libc.syscall(444, None, C.c_size_t(0), 1))
ALL = (1 << {1: 13, 2: 14, 3: 15, 4: 15}.get(abi, 16)) - 1
attr = C.create_string_buffer(struct.pack('Q', ALL))
rules = check(libc.syscall(444, attr, C.c_size_t(8), 0))
def allow(path, access):
    if not os.path.exists(path): return
    fd = os.open(path, os.O_PATH)
    buf = C.create_string_buffer(struct.pack('=Qi', access & ALL, fd))
    check(libc.syscall(445, rules, 1, buf, 0)); os.close(fd)
for p in ['/usr', '/lib', '/lib64', '/bin', '/etc', '/var/lib', '/var/cache/fontconfig', '/var/spool', '/sys/devices/system/cpu']: allow(p, 1 | 4 | 8)
for p in ['/proc/meminfo', '/proc/cpuinfo', '/proc/filesystems', '/proc/self']: allow(p, 4 | 8 if os.path.isdir(p) else 4)
# LibreOffice creates its local IPC socket in /tmp: socket create/remove only, no reading or writing files there
allow('/tmp', 1 << 9 | 1 << 5)
allow(work, ALL); allow('/dev/null', 2 | 4 | 1 << 14); allow('/dev/urandom', 4)
check(libc.prctl(38, 1, 0, 0, 0))
check(libc.syscall(446, rules, 0))
# Network (seccomp): only local Unix sockets; io_uring refused because it can bypass this
ins = lambda code, k, jt=0, jf=0: struct.pack('HBBI', code, jt, jf, k)
prog = b''.join([ins(0x20, 4), ins(0x15, arch, 1, 0), ins(0x06, 0x80000000), ins(0x20, 0),
    ins(0x35, 0x40000000, 4, 0), ins(0x15, 425, 3, 0), ins(0x15, sock, 0, 3), ins(0x20, 16), ins(0x15, 1, 1, 0),
    ins(0x06, 0x00050001), ins(0x06, 0x7FFF0000)])
class Prog(C.Structure): _fields_ = [('len', C.c_ushort), ('filter', C.c_void_p)]
code = C.create_string_buffer(prog)
check(libc.prctl(22, 2, C.byref(Prog(len(prog) // 8, C.cast(code, C.c_void_p)))))
os.execvp(cmd[0], cmd)
