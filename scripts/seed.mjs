import mysql from 'mysql2/promise';

async function seed() {
  const conn = await mysql.createConnection(process.env.DATABASE_URL);

  // Categories
  const cats = [
    ['Tente Brandalar', 'tente-brandalar', 'Güneş ve yağmur koruması için yüksek kaliteli tente brandalar'],
    ['Çadır Brandalar', 'cadir-brandalar', 'Etkinlik ve kamp için dayanıklı çadır brandalar'],
    ['File Brandalar', 'file-brandalar', 'Havalandırma gerektiren alanlar için file branda çözümleri'],
    ['Reklam Brandaları', 'reklam-brandalari', 'İşletmenizi öne çıkaran baskılı reklam brandaları'],
    ['Özel Tasarım', 'ozel-tasarim', 'Tamamen kişiselleştirilmiş özel tasarım branda çözümleri'],
  ];

  for (const [name, slug, desc] of cats) {
    try {
      await conn.execute('INSERT IGNORE INTO categories (name, slug, description) VALUES (?,?,?)', [name, slug, desc]);
    } catch (e) { console.log('cat err:', e.message); }
  }

  const [catRows] = await conn.execute('SELECT id, slug FROM categories');
  const catMap = {};
  for (const r of catRows) catMap[r.slug] = r.id;

  const products = [
    {
      categoryId: catMap['tente-brandalar'],
      name: 'Standart Tente Branda',
      slug: 'standart-tente-branda',
      description: 'Evler ve işyerleri için ideal, UV korumalı, su geçirmez standart tente branda. 650 gr/m² yoğunluğunda PVC kaplı polyester kumaş ile üretilmektedir.',
      shortDescription: 'UV korumalı, su geçirmez PVC tente branda',
      basePrice: '150.00',
      pricePerSqm: '85.00',
      materials: JSON.stringify(['PVC Kaplı Polyester', 'Oxford Kumaş', 'Polietilen']),
      colors: JSON.stringify(['#FFFFFF', '#000000', '#FF0000', '#0000FF', '#008000', '#FFFF00', '#808080', '#FFA500']),
      isActive: 1,
      isFeatured: 1,
    },
    {
      categoryId: catMap['tente-brandalar'],
      name: 'Premium Tente Branda',
      slug: 'premium-tente-branda',
      description: 'Yüksek dayanımlı, 900 gr/m² PVC kaplı polyester kumaştan üretilen premium tente branda.',
      shortDescription: '900 gr/m² premium PVC tente branda',
      basePrice: '200.00',
      pricePerSqm: '120.00',
      materials: JSON.stringify(['Premium PVC', 'Ağır Polyester', 'Alüminyum Takviyeli']),
      colors: JSON.stringify(['#FFFFFF', '#000000', '#1a1a2e', '#16213e', '#0f3460', '#e94560']),
      isActive: 1,
      isFeatured: 1,
    },
    {
      categoryId: catMap['cadir-brandalar'],
      name: 'Etkinlik Çadır Brandası',
      slug: 'etkinlik-cadir-brandasi',
      description: 'Açık hava etkinlikleri için tasarlanmış, güçlü ve hafif çadır brandası.',
      shortDescription: 'Hafif ve dayanıklı etkinlik çadır brandası',
      basePrice: '300.00',
      pricePerSqm: '95.00',
      materials: JSON.stringify(['Alüminyum Çerçeveli', 'Polyester 600D', 'Fiberglas']),
      colors: JSON.stringify(['#FFFFFF', '#000000', '#FF0000', '#0000FF', '#008000']),
      isActive: 1,
      isFeatured: 0,
    },
    {
      categoryId: catMap['file-brandalar'],
      name: 'Gölge File Branda',
      slug: 'golge-file-branda',
      description: 'Bahçe, tarım ve inşaat alanları için ideal gölge file branda. %70 gölgeleme oranı.',
      shortDescription: '%70 gölgeleme oranlı file branda',
      basePrice: '80.00',
      pricePerSqm: '45.00',
      materials: JSON.stringify(['HDPE File', 'Polipropilen', 'Alüminyum Takviyeli']),
      colors: JSON.stringify(['#228B22', '#000000', '#808080', '#A0522D']),
      isActive: 1,
      isFeatured: 0,
    },
    {
      categoryId: catMap['reklam-brandalari'],
      name: 'Dijital Baskılı Reklam Brandası',
      slug: 'dijital-baskili-reklam-brandasi',
      description: 'Yüksek çözünürlüklü dijital baskı ile işletmenizi öne çıkarın.',
      shortDescription: 'Yüksek çözünürlüklü dijital baskılı reklam brandası',
      basePrice: '250.00',
      pricePerSqm: '150.00',
      materials: JSON.stringify(['Vinil PVC', 'Mesh Vinil', 'Backlit Kumaş']),
      colors: JSON.stringify(['#FFFFFF', '#000000']),
      isActive: 1,
      isFeatured: 1,
    },
    {
      categoryId: catMap['ozel-tasarim'],
      name: 'Özel Tasarım Branda',
      slug: 'ozel-tasarim-branda',
      description: 'Tamamen size özel tasarlanmış branda çözümü. Boyut, renk, malzeme ve baskı seçeneklerini kendiniz belirleyin.',
      shortDescription: 'Tamamen kişiselleştirilmiş özel branda',
      basePrice: '180.00',
      pricePerSqm: '100.00',
      materials: JSON.stringify(['PVC Kaplı Polyester', 'Oxford Kumaş', 'Premium PVC', 'Mesh Vinil']),
      colors: JSON.stringify(['#FFFFFF', '#000000', '#FF0000', '#0000FF', '#008000', '#FFFF00', '#FFA500', '#800080']),
      isActive: 1,
      isFeatured: 1,
    },
  ];

  for (const p of products) {
    try {
      await conn.execute(
        'INSERT IGNORE INTO products (categoryId, name, slug, description, shortDescription, basePrice, pricePerSqm, materials, colors, isActive, isFeatured) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        [p.categoryId, p.name, p.slug, p.description, p.shortDescription, p.basePrice, p.pricePerSqm, p.materials, p.colors, p.isActive, p.isFeatured]
      );
      console.log('Seeded:', p.name);
    } catch (e) { console.log('product err:', e.message); }
  }

  await conn.end();
  console.log('Seed complete!');
}

seed().catch(console.error);
