#!/usr/bin/perl
# Local server for the machine, in Perl because every Mac has Perl (python3 is not always installed).
# Same job as _serve.py:  perl serve.pl   then open http://localhost:8123
#  1. serves the site from this folder, never cached
#  2. POST /print -> turns the receipt into ESC/POS printer commands and sends them raw to the thermal printer
#     (macOS's own driver for it is wrong). Every receipt is also saved as prints/last.bin.
#     The printer is found by itself (a name with POS / STMicro / receipt / thermal in it, never any other printer);
#     set VM_PRINTER to force a name.
use strict;
use warnings;
use IO::Socket::INET;
use File::Basename qw(dirname);
use File::Spec;
use Cwd qw(abs_path);
use JSON::PP;
use MIME::Base64 qw(decode_base64);
use Unicode::Normalize qw(NFKD);

my $HERE = dirname(abs_path($0));
my $PORT = $ENV{VM_PORT} || 8123;
$SIG{PIPE} = 'IGNORE';
$SIG{CHLD} = 'IGNORE';

my %TYPE = (html => 'text/html; charset=utf-8', js => 'text/javascript', mjs => 'text/javascript', css => 'text/css',
  json => 'application/json', png => 'image/png', jpg => 'image/jpeg', jpeg => 'image/jpeg', gif => 'image/gif',
  svg => 'image/svg+xml', ico => 'image/x-icon', woff2 => 'font/woff2', woff => 'font/woff', wasm => 'application/wasm',
  task => 'application/octet-stream', bin => 'application/octet-stream', md => 'text/plain; charset=utf-8', txt => 'text/plain; charset=utf-8');

# ---------- the printer ----------
sub find_printer {
  return $ENV{VM_PRINTER} if $ENV{VM_PRINTER};
  my @names = map { /^printer (\S+)/ ? $1 : () } split /\n/, `lpstat -p 2>/dev/null`;
  my ($pos) = grep { /POS|STMicro|receipt|thermal/i } @names;
  return $pos || '';     # never fall back to another printer: raw receipt codes would print garbage pages on it
}

sub ascii_only {
  my $s = shift // '';
  $s =~ s/\x{2026}/.../g; $s =~ tr/\x{2018}\x{2019}\x{201C}\x{201D}\x{2013}\x{2014}/''""\-\-/;
  $s = NFKD($s);
  $s =~ s/[^\x00-\x7F]//g;
  return $s;
}

sub escpos {
  my ($blocks) = @_;
  my ($ESC, $GS) = ("\x1b", "\x1d");
  my $out = "$ESC@";                                            # reset
  for my $b (@$blocks) {
    if ($b->{img}) {                                           # 1-bit raster, already dithered by the page
      my ($w, $h) = (int $b->{img}{w}, int $b->{img}{h});
      my $bits = decode_base64($b->{img}{bits});
      my $rb = int($w / 8);
      $out .= "${ESC}a\x01";                                   # centre
      for (my $y = 0; $y < $h; $y += 240) {                    # in strips: the printer's buffer is small
        my $n = $h - $y < 240 ? $h - $y : 240;
        $out .= "${GS}v0\x00" . pack('C4', $rb & 255, $rb >> 8, $n & 255, $n >> 8) . substr($bits, $y * $rb, $n * $rb);
      }
      $out .= "\n${ESC}a\x00";
    } else {
      $out .= "${ESC}a" . ($b->{c} ? "\x01" : "\x00");
      $out .= "${ESC}E\x01" if $b->{b};
      $out .= ascii_only($b->{t}) . "\n";
      $out .= "${ESC}E\x00" if $b->{b};
    }
  }
  return $out . "${ESC}a\x00${ESC}d\x08${GS}V\x01";            # feed past the blade, cut
}

# ---------- http ----------
sub reply {
  my ($c, $code, $type, $body, $head) = @_;
  my %txt = (200 => 'OK', 400 => 'Bad Request', 403 => 'Forbidden', 404 => 'Not Found', 500 => 'Server Error', 503 => 'Service Unavailable');
  print $c "HTTP/1.1 $code " . ($txt{$code} || 'OK') . "\r\nContent-Type: $type\r\nContent-Length: " . length($body)
    . "\r\nCache-Control: no-store\r\nConnection: close\r\n" . ($head || '') . "\r\n" . $body;
}
sub json_reply { my ($c, $code, $data) = @_; reply($c, $code, 'application/json', encode_json($data)); }

sub do_print {
  my ($c, $body) = @_;
  my ($data, $raw);
  eval { $data = decode_json($body); $raw = escpos($data->{blocks}); 1 } or return json_reply($c, 400, { ok => JSON::PP::false, error => "$@" });
  mkdir "$HERE/prints";
  my $path = "$HERE/prints/last.bin";
  open my $f, '>:raw', $path or return json_reply($c, 500, { ok => JSON::PP::false, error => "cannot write $path" });
  print $f $raw; close $f;
  my $printer = find_printer();
  if (!$printer || system('lpstat', '-p', $printer) != 0) {
    print "print: no printer found, receipt saved to prints/last.bin\n";
    return json_reply($c, 503, { ok => JSON::PP::false, error => 'printer not found', saved => $path });
  }
  my $lp = `lp -d '$printer' -o raw '$path' 2>&1`;
  my $ok = $? == 0;
  chomp $lp;
  print "print ($printer): $lp\n";
  json_reply($c, $ok ? 200 : 500, { ok => $ok ? JSON::PP::true : JSON::PP::false, lp => $lp, printer => $printer });
}

sub serve_file {
  my ($c, $path, $head_only) = @_;
  $path =~ s/\?.*//; $path =~ s/#.*//;
  $path =~ s/%([0-9A-Fa-f]{2})/chr(hex $1)/ge;
  $path .= 'index.html' if $path =~ m{/$};
  return reply($c, 403, 'text/plain', 'no') if $path =~ /\.\./;
  my $file = File::Spec->catfile($HERE, $path);
  return reply($c, 404, 'text/plain', 'not found') unless -f $file;
  my ($ext) = $file =~ /\.([^.\/]+)$/;
  open my $f, '<:raw', $file or return reply($c, 404, 'text/plain', 'not found');
  local $/; my $data = <$f>; close $f;
  reply($c, 200, $TYPE{lc($ext // '')} || 'application/octet-stream', $head_only ? '' : $data);
}

my $server = IO::Socket::INET->new(LocalAddr => '127.0.0.1', LocalPort => $PORT, Listen => 32, ReuseAddr => 1, Proto => 'tcp')
  or die "Cannot start on port $PORT ($!). Is the machine already running?\n";
$| = 1;
my $p = find_printer();
print "Verification Machine: serving on http://localhost:$PORT  (printer: " . ($p || 'none found') . ")\n";

while (my $c = $server->accept) {
  binmode $c;
  my $pid = fork;                                              # one process per request, so files load in parallel
  if (!defined $pid) { close $c; next; }
  if ($pid) { close $c; next; }
  close $server;
  my $req = <$c> // '';
  my ($method, $path) = $req =~ m{^(\w+)\s+(\S+)};
  my %h;
  while (my $line = <$c>) { last if $line =~ /^\r?\n$/; $h{lc $1} = $2 if $line =~ /^([^:]+):\s*(.*?)\r?\n$/; }
  if (!$method) { close $c; exit 0; }
  if ($method eq 'POST' && $path eq '/print') {
    my $len = $h{'content-length'} || 0; my $body = '';
    while (length($body) < $len) { my $n = read($c, $body, $len - length($body), length($body)); last unless $n; }
    do_print($c, $body);
  } elsif ($method eq 'GET' || $method eq 'HEAD') {
    serve_file($c, $path, $method eq 'HEAD');
  } else {
    reply($c, 404, 'text/plain', 'not found');
  }
  close $c;
  exit 0;
}
