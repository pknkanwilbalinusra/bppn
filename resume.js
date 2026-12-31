/* resume.js — membuat berkas resume satu aset dalam format Word (.docx) atau PDF.
   Tidak memakai pustaka luar: .docx disusun sendiri sebagai arsip ZIP berisi OOXML,
   PDF memakai dialog cetak bawaan peramban (Simpan sebagai PDF). */
(function () {
  'use strict';

  /* ================= penulis ZIP (metode simpan, tanpa kompresi) ================= */
  var CRC = (function () {
    var t = new Int32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c;
    }
    return function (buf) {
      var c = -1;
      for (var i = 0; i < buf.length; i++) c = (c >>> 8) ^ t[(c ^ buf[i]) & 0xFF];
      return (c ^ -1) >>> 0;
    };
  })();

  function utf8(s) {
    if (window.TextEncoder) return new TextEncoder().encode(s);
    var u = unescape(encodeURIComponent(s)), a = new Uint8Array(u.length);
    for (var i = 0; i < u.length; i++) a[i] = u.charCodeAt(i);
    return a;
  }

  function zip(berkas) {
    // berkas: [{nama, data(Uint8Array)}]
    var potong = [], pusat = [], offset = 0;
    var now = new Date();
    var jam = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() / 2)) & 0xFFFF;
    var tgl = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xFFFF;

    function w16(a, i, v) { a[i] = v & 0xFF; a[i + 1] = (v >>> 8) & 0xFF; }
    function w32(a, i, v) { w16(a, i, v & 0xFFFF); w16(a, i + 2, (v >>> 16) & 0xFFFF); }

    berkas.forEach(function (f) {
      var nama = utf8(f.nama), data = f.data, crc = CRC(data);
      var lok = new Uint8Array(30 + nama.length);
      w32(lok, 0, 0x04034B50); w16(lok, 4, 20); w16(lok, 6, 0x0800); w16(lok, 8, 0);
      w16(lok, 10, jam); w16(lok, 12, tgl);
      w32(lok, 14, crc); w32(lok, 18, data.length); w32(lok, 22, data.length);
      w16(lok, 26, nama.length); w16(lok, 28, 0);
      lok.set(nama, 30);
      potong.push(lok, data);

      var ctr = new Uint8Array(46 + nama.length);
      w32(ctr, 0, 0x02014B50); w16(ctr, 4, 20); w16(ctr, 6, 20); w16(ctr, 8, 0x0800); w16(ctr, 10, 0);
      w16(ctr, 12, jam); w16(ctr, 14, tgl);
      w32(ctr, 16, crc); w32(ctr, 20, data.length); w32(ctr, 24, data.length);
      w16(ctr, 28, nama.length); w16(ctr, 30, 0); w16(ctr, 32, 0);
      w16(ctr, 34, 0); w16(ctr, 36, 0); w32(ctr, 38, 0); w32(ctr, 42, offset);
      ctr.set(nama, 46);
      pusat.push(ctr);
      offset += lok.length + data.length;
    });

    var pusatPjg = pusat.reduce(function (s, b) { return s + b.length; }, 0);
    var akhir = new Uint8Array(22);
    w32(akhir, 0, 0x06054B50); w16(akhir, 4, 0); w16(akhir, 6, 0);
    w16(akhir, 8, berkas.length); w16(akhir, 10, berkas.length);
    w32(akhir, 12, pusatPjg); w32(akhir, 16, offset); w16(akhir, 20, 0);

    var semua = potong.concat(pusat, [akhir]);
    var total = semua.reduce(function (s, b) { return s + b.length; }, 0);
    var out = new Uint8Array(total), p = 0;
    semua.forEach(function (b) { out.set(b, p); p += b.length; });
    return out;
  }

  /* ================= bantu ================= */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function bersih(v) {
    var s = String(v == null ? '' : v).trim();
    return /^(-|--|–|—|n\/a|na|tidak ada|null|none)$/i.test(s) ? '' : s;
  }
  function namaBerkas(a, ext) {
    var s = (a.kode || a.id || 'aset') + ' ' + (a.nama || '');
    s = s.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
    return 'Resume Aset - ' + s + '.' + ext;
  }
  function unduh(blob, nama) {
    var u = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = u; a.download = nama;
    document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(u); }, 1500);
  }

  /* ================= OOXML ================= */
  var EMU = 9525;                 // 1 piksel (96 dpi) dalam EMU
  var LEBAR_ISI = 9638;           // lebar isi A4 (twip) dengan margin 2 cm
  var BIRU = '0B2D5E', EMAS = 'F2B10B', EMASTUA = '9A6F06', ABU = '5A6B7C',
      BIRUMUDA = 'E9F0F9', GARIS = 'C3D4E9', TINTA = '14202E';

  function rPr(o) {
    o = o || {};
    return '<w:rPr>' +
      '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>' +
      (o.b ? '<w:b/>' : '') + (o.i ? '<w:i/>' : '') +
      (o.caps ? '<w:caps/>' : '') +
      '<w:color w:val="' + (o.c || TINTA) + '"/>' +
      '<w:sz w:val="' + (o.sz || 19) + '"/><w:szCs w:val="' + (o.sz || 19) + '"/>' +
      '</w:rPr>';
  }
  function run(teks, o) {
    return '<w:r>' + rPr(o) + '<w:t xml:space="preserve">' + esc(teks) + '</w:t></w:r>';
  }
  function p(isi, o) {
    o = o || {};
    var pPr = '<w:pPr>' +
      '<w:spacing w:before="' + (o.before || 0) + '" w:after="' +
        (o.after == null ? 110 : o.after) + '" w:line="260" w:lineRule="auto"/>' +
      (o.ind ? '<w:ind w:left="' + o.ind + '" w:hanging="200"/>' : '') +
      (o.keep ? '<w:keepNext/>' : '') +
      (o.garisBawah ? '<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="3" w:color="' + EMAS + '"/></w:pBdr>' : '') +
      (o.shd ? '<w:shd w:val="clear" w:color="auto" w:fill="' + o.shd + '"/>' : '') +
      '</w:pPr>';
    return '<w:p>' + pPr + isi + '</w:p>';
  }
  function kosong(tinggi) { return p(run('', { sz: tinggi || 8 }), { after: 0 }); }

  function judulBab(no, teks) {
    return p(run(('0' + no).slice(-2) + '  ', { b: true, sz: 22, c: EMASTUA }) +
             run(teks, { b: true, sz: 22, c: BIRU }),
             { before: 260, after: 120, keep: true, garisBawah: true });
  }

  function sel(teks, o) {
    o = o || {};
    return '<w:tc><w:tcPr><w:tcW w:w="' + o.w + '" w:type="dxa"/>' +
      (o.shd ? '<w:shd w:val="clear" w:color="auto" w:fill="' + o.shd + '"/>' : '') +
      '<w:tcBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:right w:val="nil"/>' +
      '<w:bottom w:val="single" w:sz="2" w:color="' + GARIS + '"/></w:tcBorders>' +
      '<w:tcMar><w:top w:w="70" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/>' +
      '<w:left w:w="110" w:type="dxa"/><w:right w:w="110" w:type="dxa"/></w:tcMar>' +
      '</w:tcPr>' + (o.xml || p(run(teks, o), { after: 0 })) + '</w:tc>';
  }

  function tabel(baris, kolom, kepala) {
    var rows = '';
    if (kepala) {
      rows += '<w:tr><w:trPr><w:tblHeader/></w:trPr>' + kepala.map(function (t, i) {
        return sel(t, { w: kolom[i], shd: BIRU, b: true, sz: 17, c: 'FFFFFF' });
      }).join('') + '</w:tr>';
    }
    baris.forEach(function (r, ri) {
      rows += '<w:tr>' + r.map(function (t, ci) {
        return sel(t, {
          w: kolom[ci],
          shd: kepala ? (ri % 2 ? BIRUMUDA : null) : (ci === 0 ? BIRUMUDA : null),
          b: ci === 0, sz: 18, c: ci === 0 ? BIRU : TINTA,
        });
      }).join('') + '</w:tr>';
    });
    return '<w:tbl><w:tblPr><w:tblW w:w="' + LEBAR_ISI + '" w:type="dxa"/>' +
      '<w:tblLayout w:type="fixed"/><w:tblBorders>' +
      '<w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/>' +
      '<w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders></w:tblPr>' +
      '<w:tblGrid>' + kolom.map(function (w) { return '<w:gridCol w:w="' + w + '"/>'; }).join('') +
      '</w:tblGrid>' + rows + '</w:tbl>';
  }

  function butir(teks) {
    return p(run('▪  ', { c: EMAS, b: true, sz: 18 }) + run(teks, { sz: 18 }),
             { ind: 340, after: 60 });
  }

  function gambarXml(id, lebarPx, tinggiPx, nama) {
    var cx = Math.round(lebarPx * EMU), cy = Math.round(tinggiPx * EMU);
    return '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">' +
      '<wp:extent cx="' + cx + '" cy="' + cy + '"/>' +
      '<wp:docPr id="' + id + '" name="Gambar ' + id + '" descr="' + esc(nama) + '"/>' +
      '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
      '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
      '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
      '<pic:nvPicPr><pic:cNvPr id="' + id + '" name="Gambar ' + id + '"/><pic:cNvPicPr/></pic:nvPicPr>' +
      '<pic:blipFill><a:blip r:embed="rId' + (100 + id) + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
      '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm>' +
      '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>' +
      '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
  }

  /* ================= susun isi resume ================= */
  /* d = { kode, nama, alamat, wilayah, status, tahap, selesai, ringkasan,
           data: [[label, isi]], dokumen: [..], nilai: [[label, isi]],
           catatan: [{teks, meta}], foto: [{bytes, mime, w, h, ket}],
           koordinat, maps, dibuat } */

  function bagian(d) {
    var bab = [];
    if (d.ringkasan) bab.push({ judul: 'Ringkasan', jenis: 'teks', isi: [d.ringkasan] });
    if (d.data && d.data.length) bab.push({ judul: 'Data aset', jenis: 'kv', isi: d.data });
    if (d.nilai && d.nilai.length) bab.push({ judul: 'Penilaian aset', jenis: 'kv', isi: d.nilai });
    if (d.dokumen && d.dokumen.length) bab.push({ judul: 'Dokumen kepemilikan', jenis: 'butir', isi: d.dokumen });
    if (d.catatan && d.catatan.length) bab.push({ judul: 'Permasalahan dan perkembangan', jenis: 'catatan', isi: d.catatan });
    if (d.koordinat) bab.push({ judul: 'Lokasi', jenis: 'kv', isi: [['Koordinat', d.koordinat]].concat(d.maps ? [['Google Maps', d.maps]] : []) });
    if (d.foto && d.foto.length) bab.push({ judul: 'Foto aset', jenis: 'foto', isi: d.foto });
    return bab;
  }

  /* ---------------- Word ---------------- */
  function docx(d) {
    var isi = '', nomor = 0, media = [], rels = '';

    // kepala
    isi += p(run('KEMENTERIAN KEUANGAN REPUBLIK INDONESIA', { b: true, sz: 15, c: EMAS }), { after: 50, shd: BIRU });
    isi += p(run('Direktorat Jenderal Kekayaan Negara · Kanwil Bali, NTB dan NTT', { sz: 16, c: 'FFFFFF' }), { after: 0, shd: BIRU });
    isi += kosong(10);
    isi += p(run('RESUME ASET', { b: true, sz: 15, c: EMASTUA, caps: true }), { before: 160, after: 50 });
    isi += p(run(d.kode || '—', { b: true, sz: 26, c: EMASTUA }), { after: 90 });
    isi += p(run(d.nama || '', { b: true, sz: 38, c: BIRU }), { after: 90 });
    if (d.alamat) isi += p(run(d.alamat, { sz: 20, c: TINTA }), { after: 50 });
    if (d.wilayah) isi += p(run(d.wilayah, { sz: 18, c: ABU }), { after: 90 });
    if (d.status) isi += p(run(d.status, { b: true, sz: 18, c: BIRU }), { after: 60 });
    if (d.selesai) {
      isi += p(run('TELAH SELESAI — ' + d.selesai, { b: true, sz: 17, c: BIRU }), { before: 80, after: 0, shd: EMAS });
    }
    isi += kosong(10);

    bagian(d).forEach(function (b) {
      isi += judulBab(++nomor, b.judul);
      if (b.jenis === 'teks') {
        b.isi.forEach(function (t) { isi += p(run(t, { sz: 19 }), { after: 110 }); });
      } else if (b.jenis === 'kv') {
        isi += tabel(b.isi, [2800, LEBAR_ISI - 2800]);
        isi += kosong(8);
      } else if (b.jenis === 'butir') {
        b.isi.forEach(function (t) { isi += butir(t); });
      } else if (b.jenis === 'catatan') {
        b.isi.forEach(function (c, i) {
          isi += p(run((i + 1) + '.  ', { b: true, sz: 18, c: EMASTUA }) + run(c.teks, { sz: 18 }),
                   { ind: 340, after: c.meta ? 20 : 70 });
          if (c.meta) isi += p(run(c.meta, { i: true, sz: 15, c: ABU }), { ind: 340, after: 70 });
        });
      } else if (b.jenis === 'foto') {
        b.isi.forEach(function (f, i) {
          var id = i + 1, lebar = 420;
          var tinggi = f.w && f.h ? Math.round(lebar * f.h / f.w) : Math.round(lebar * 0.68);
          if (tinggi > 430) { tinggi = 430; lebar = f.w && f.h ? Math.round(430 * f.w / f.h) : lebar; }
          media.push({ nama: 'word/media/gambar' + id + (f.mime === 'image/png' ? '.png' : '.jpeg'), data: f.bytes });
          rels += '<Relationship Id="rId' + (100 + id) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image"' +
                  ' Target="media/gambar' + id + (f.mime === 'image/png' ? '.png' : '.jpeg') + '"/>';
          isi += p(gambarXml(id, lebar, tinggi, f.ket || ''), { after: 40 });
          isi += p(run(f.ket || '—', { i: true, sz: 15, c: ABU }), { after: 150 });
        });
      }
    });

    isi += p(run('Dibuat dari situs Profil Aset Kanwil DJKN Bali Nusra pada ' + d.dibuat +
                 '. Bukan dokumen resmi; nomor, tanggal, luas, dan nilai perlu dicocokkan dengan dokumen asli.',
                 { sz: 15, c: EMASTUA }), { before: 240, after: 0, shd: 'FDF4DC' });

    var doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"' +
      ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"' +
      ' xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">' +
      '<w:body>' + isi +
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>' +
      '<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/>' +
      '</w:sectPr></w:body></w:document>';

    var ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Default Extension="jpeg" ContentType="image/jpeg"/>' +
      '<Default Extension="png" ContentType="image/png"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '</Types>';

    var relsRoot = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      '</Relationships>';

    var relsDoc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rels + '</Relationships>';

    var berkas = [
      { nama: '[Content_Types].xml', data: utf8(ct) },
      { nama: '_rels/.rels', data: utf8(relsRoot) },
      { nama: 'word/document.xml', data: utf8(doc) },
      { nama: 'word/_rels/document.xml.rels', data: utf8(relsDoc) },
    ].concat(media.map(function (m) { return { nama: m.nama, data: m.data }; }));

    return new Blob([zip(berkas)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }

  /* ---------------- PDF lewat dialog cetak ---------------- */
  function htmlCetak(d) {
    var h = '';
    h += '<header class="kop"><div class="kop-t">KEMENTERIAN KEUANGAN REPUBLIK INDONESIA</div>' +
         '<div class="kop-s">Direktorat Jenderal Kekayaan Negara · Kanwil Bali, NTB dan NTT</div></header>';
    h += '<div class="eyebrow">Resume Aset</div>';
    h += '<div class="kode">' + esc(d.kode || '—') + '</div>';
    h += '<h1>' + esc(d.nama || '') + '</h1>';
    if (d.alamat) h += '<p class="alamat">' + esc(d.alamat) + '</p>';
    if (d.wilayah) h += '<p class="wilayah">' + esc(d.wilayah) + '</p>';
    if (d.status) h += '<p class="status">' + esc(d.status) + '</p>';
    if (d.selesai) h += '<p class="selesai">Telah selesai — ' + esc(d.selesai) + '</p>';

    var no = 0;
    bagian(d).forEach(function (b) {
      h += '<h2><span>' + ('0' + (++no)).slice(-2) + '</span>' + esc(b.judul) + '</h2>';
      if (b.jenis === 'teks') b.isi.forEach(function (t) { h += '<p>' + esc(t) + '</p>'; });
      else if (b.jenis === 'kv') {
        h += '<table class="kv">' + b.isi.map(function (r) {
          return '<tr><th>' + esc(r[0]) + '</th><td>' + esc(r[1]) + '</td></tr>';
        }).join('') + '</table>';
      } else if (b.jenis === 'butir') {
        h += '<ul>' + b.isi.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>';
      } else if (b.jenis === 'catatan') {
        h += '<ol class="cat">' + b.isi.map(function (c) {
          return '<li>' + esc(c.teks) + (c.meta ? '<span class="meta">' + esc(c.meta) + '</span>' : '') + '</li>';
        }).join('') + '</ol>';
      } else if (b.jenis === 'foto') {
        h += '<div class="galeri">' + b.isi.map(function (f) {
          return '<figure><img src="' + f.url + '" alt=""><figcaption>' + esc(f.ket || '—') + '</figcaption></figure>';
        }).join('') + '</div>';
      }
    });
    h += '<p class="sumber">Dibuat dari situs Profil Aset Kanwil DJKN Bali Nusra pada ' + esc(d.dibuat) +
         '. Bukan dokumen resmi; nomor, tanggal, luas, dan nilai perlu dicocokkan dengan dokumen asli.</p>';

    return '<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><title>' +
      esc(namaBerkas(d, 'pdf').replace(/\.pdf$/, '')) + '</title><style>' + CSS_CETAK + '</style></head><body>' +
      h + '</body></html>';
  }

  var CSS_CETAK = [
    '@page{size:A4;margin:18mm 16mm}',
    '*{box-sizing:border-box}',
    'body{margin:0;font:10.5pt/1.5 Calibri,"Segoe UI",system-ui,sans-serif;color:#14202E;-webkit-print-color-adjust:exact;print-color-adjust:exact}',
    '.kop{background:#0B2D5E;color:#fff;padding:7mm 8mm;margin:0 0 8mm}',
    '.kop-t{color:#F2B10B;font-weight:700;font-size:8.5pt;letter-spacing:.09em}',
    '.kop-s{font-size:9.5pt;margin-top:1.5mm;color:#D5E2F2}',
    '.eyebrow{font-size:8.5pt;letter-spacing:.14em;text-transform:uppercase;color:#9A6F06;font-weight:700}',
    '.kode{font-size:15pt;font-weight:700;color:#9A6F06;margin:1.5mm 0 2mm}',
    'h1{font-size:21pt;line-height:1.15;margin:0 0 3mm;color:#0B2D5E;letter-spacing:-.015em}',
    '.alamat{margin:0 0 1mm;font-size:11pt}.wilayah{margin:0 0 2mm;color:#5A6B7C}',
    '.status{margin:0;font-weight:700;color:#0B2D5E}',
    '.selesai{display:inline-block;background:#F2B10B;color:#0B2D5E;font-weight:700;padding:1.5mm 3mm;margin:3mm 0 0}',
    'h2{font-size:12.5pt;color:#0B2D5E;margin:8mm 0 3mm;padding-bottom:1.5mm;border-bottom:.8mm solid #F2B10B;page-break-after:avoid;display:flex;gap:3mm}',
    'h2 span{color:#9A6F06}',
    'p{margin:0 0 2.5mm}',
    'table.kv{width:100%;border-collapse:collapse;margin:0 0 4mm}',
    'table.kv th{width:30%;text-align:left;background:#E9F0F9;color:#0B2D5E;font-weight:600;padding:1.8mm 2.5mm;border-bottom:.3pt solid #C3D4E9;vertical-align:top}',
    'table.kv td{padding:1.8mm 2.5mm;border-bottom:.3pt solid #C3D4E9;vertical-align:top}',
    'tr{page-break-inside:avoid}',
    'ul,ol{margin:0 0 4mm;padding-left:6mm}li{margin:0 0 1.5mm}',
    'ol.cat li{margin:0 0 3mm}',
    '.meta{display:block;font-size:8pt;font-style:italic;color:#5A6B7C;margin-top:.8mm}',
    '.galeri{display:grid;grid-template-columns:1fr 1fr;gap:5mm}',
    'figure{margin:0;page-break-inside:avoid}',
    'figure img{width:100%;height:55mm;object-fit:cover;display:block}',
    'figcaption{font-size:8pt;color:#5A6B7C;font-style:italic;margin-top:1.2mm;border-left:.8mm solid #F2B10B;padding-left:2mm}',
    '.sumber{margin-top:8mm;background:#FDF4DC;color:#9A6F06;font-size:8.5pt;padding:3mm}',
  ].join('');

  function cetak(d) {
    var w = window.open('', '_blank');
    if (!w) return Promise.reject(new Error('Jendela baru diblokir peramban. Izinkan pop-up untuk situs ini, lalu coba lagi.'));
    w.document.open();
    w.document.write(htmlCetak(d));
    w.document.close();
    return new Promise(function (res) {
      var mulai = function () {
        setTimeout(function () { try { w.focus(); w.print(); } catch (e) {} res(); }, 350);
      };
      if (w.document.readyState === 'complete') mulai();
      else w.addEventListener('load', mulai);
      setTimeout(mulai, 2500);
    });
  }

  window.ASET_RESUME = { docx: docx, cetak: cetak, htmlCetak: htmlCetak, bagian: bagian,
                         _zip: zip, _utf8: utf8, _esc: esc, _bersih: bersih,
                         _unduh: unduh, _namaBerkas: namaBerkas,
                         _p: p, _run: run, _tabel: tabel, _butir: butir,
                         _judulBab: judulBab, _kosong: kosong, _gambarXml: gambarXml,
                         _LEBAR_ISI: LEBAR_ISI, _warna: { BIRU: BIRU, EMAS: EMAS, EMASTUA: EMASTUA,
                                                          ABU: ABU, BIRUMUDA: BIRUMUDA, TINTA: TINTA } };
})();
