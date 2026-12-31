#!/bin/bash
# As root on a fresh Linux (in a container): installs the built packages the normal way and tests both installed programs.  distro.sh <folder with packages> <folder with node>
set -e; D=$1; export PATH="$2/bin:$PATH"; . /etc/os-release; echo "== $PRETTY_NAME"
if command -v apt-get >/dev/null; then export DEBIAN_FRONTEND=noninteractive; apt-get update -q >/dev/null; apt-get install -y -q xvfb "$D"/*.deb > /tmp/i.log 2>&1 || { tail -30 /tmp/i.log; exit 1; }
elif command -v dnf >/dev/null; then dnf install -y -q xorg-x11-server-Xvfb procps-ng "$D"/*.rpm > /tmp/i.log 2>&1 || { tail -30 /tmp/i.log; exit 1; }
elif command -v zypper >/dev/null; then zypper -n --no-gpg-checks install --allow-unsigned-rpm xorg-x11-server-Xvfb shadow util-linux "$D"/*.rpm > /tmp/i.log 2>&1 || { tail -30 /tmp/i.log; exit 1; }
else pacman -Syu --noconfirm --needed xorg-server-xvfb > /tmp/i.log 2>&1; pacman -U --noconfirm "$D"/*.pkg.tar.xz >> /tmp/i.log 2>&1 || { tail -30 /tmp/i.log; exit 1; }; fi
echo "installed"; ldd /opt/LazyRoom/lazyroom /opt/LazyRoom/resources/engine/llama-server | grep 'not found' && exit 1 || true
id tester >/dev/null 2>&1 || useradd -m tester; cp -r "$(dirname "$0")/.." /home/tester/desktop; chown -R tester /home/tester/desktop
cat > /tmp/t.sh <<'T'
Xvfb :77 -screen 0 1600x1000x24 >/dev/null 2>&1 & X=$!; export DISPLAY=:77 PA_SLOW=${PA_SLOW:-3}; sleep 1; cd ~/desktop; r=0
ls -l /opt/LazyRoom/chrome-sandbox; timeout 8 /opt/LazyRoom/lazyroom --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --user-data-dir=/tmp/first 2>&1 | head -12
node test/run.js /opt/LazyRoom/lazyroom || r=1; node test/run.js --lite "/opt/LazyRoom Lite/lazyroom-lite" || r=1; node test/engine.js /opt/LazyRoom/lazyroom || r=1; kill $X; exit $r
T
chmod 755 /tmp/t.sh; exec su tester -s /bin/bash -c "PATH='$2/bin:/usr/local/bin:/usr/bin:/bin' bash /tmp/t.sh"
