use super::packet::parse_tls_client_hello_handshake;
use aes::Aes128;
use aes::cipher::{BlockEncrypt, KeyInit, generic_array::GenericArray};
use aes_gcm::{
    Aes128Gcm, Nonce,
    aead::{Aead, Payload},
};
use hkdf::Hkdf;
use sha2::Sha256;

const QUIC_V1: u32 = 0x0000_0001;
const QUIC_V2: u32 = 0x6b33_43cf;

const QUIC_V1_SALT: [u8; 20] = [
    0x38, 0x76, 0x2c, 0xf7, 0xf5, 0x59, 0x34, 0xb3, 0x4d, 0x17, 0x9a, 0xe6, 0xa4, 0xc8, 0x0c,
    0xad, 0xcc, 0xbb, 0x7f, 0x0a,
];

const QUIC_V2_SALT: [u8; 20] = [
    0x0d, 0xed, 0xe3, 0xde, 0xf7, 0x00, 0xa6, 0xdb, 0x81, 0x93, 0x81, 0xbe, 0x6e, 0x26, 0x9d,
    0xcb, 0xf9, 0xbd, 0x2e, 0xd9,
];

/// Extracts the TLS SNI hostname from a QUIC Initial packet (RFC 9001 / RFC 9369).
pub fn parse_quic_initial_sni(udp_payload: &[u8]) -> Option<String> {
    if udp_payload.len() < 24 {
        return None;
    }

    let first = udp_payload[0];
    // Long Header (0x80) and Fixed Bit (0x40) must be set.
    if (first & 0xC0) != 0xC0 {
        return None;
    }

    let version = u32::from_be_bytes([
        udp_payload[1],
        udp_payload[2],
        udp_payload[3],
        udp_payload[4],
    ]);
    let pkt_type = (first & 0x30) >> 4;

    let (salt, key_label, iv_label, hp_label): (&[u8], &[u8], &[u8], &[u8]) = match version {
        QUIC_V1 if pkt_type == 0 => (&QUIC_V1_SALT, b"quic key", b"quic iv", b"quic hp"),
        QUIC_V2 if pkt_type == 1 => (&QUIC_V2_SALT, b"quicv2 key", b"quicv2 iv", b"quicv2 hp"),
        _ => return None,
    };

    let mut pos = 5;
    let dcid_len = *udp_payload.get(pos)? as usize;
    pos += 1;
    if dcid_len > 20 {
        return None;
    }
    let dcid = udp_payload.get(pos..pos + dcid_len)?;
    pos += dcid_len;

    let scid_len = *udp_payload.get(pos)? as usize;
    pos += 1;
    if scid_len > 20 {
        return None;
    }
    pos = pos.checked_add(scid_len)?;

    let token_len = read_varint(udp_payload, &mut pos)? as usize;
    pos = pos.checked_add(token_len)?;

    let length = read_varint(udp_payload, &mut pos)? as usize;
    let pn_offset = pos;
    let pkt_end = pn_offset.checked_add(length)?;
    if pkt_end > udp_payload.len() || pn_offset + 20 > udp_payload.len() {
        return None;
    }

    let (key, iv, hp) = derive_initial_keys(salt, dcid, key_label, iv_label, hp_label)?;

    // Header protection sample starts 4 bytes into the Packet Number field.
    let sample = &udp_payload[pn_offset + 4..pn_offset + 20];
    let mask = aes128_ecb_mask(&hp, sample)?;

    let unprotected_first = first ^ (mask[0] & 0x0F);
    let pn_len = ((unprotected_first & 0x03) + 1) as usize;
    if pn_offset + pn_len > pkt_end {
        return None;
    }

    let mut aad = Vec::with_capacity(pn_offset + pn_len);
    aad.push(unprotected_first);
    aad.extend_from_slice(&udp_payload[1..pn_offset]);

    let mut pn: u64 = 0;
    for i in 0..pn_len {
        let b = udp_payload[pn_offset + i] ^ mask[1 + i];
        aad.push(b);
        pn = (pn << 8) | u64::from(b);
    }

    let mut nonce_bytes = iv;
    let pn_be = pn.to_be_bytes();
    for i in 0..8 {
        nonce_bytes[4 + i] ^= pn_be[i];
    }

    let cipher = Aes128Gcm::new_from_slice(&key).ok()?;
    let ciphertext = &udp_payload[pn_offset + pn_len..pkt_end];
    let plaintext = cipher
        .decrypt(
            Nonce::from_slice(&nonce_bytes),
            Payload {
                msg: ciphertext,
                aad: &aad,
            },
        )
        .ok()?;

    let crypto_buf = extract_crypto_stream(&plaintext)?;
    parse_tls_client_hello_handshake(&crypto_buf)
}

fn derive_initial_keys(
    salt: &[u8],
    dcid: &[u8],
    key_label: &[u8],
    iv_label: &[u8],
    hp_label: &[u8],
) -> Option<([u8; 16], [u8; 12], [u8; 16])> {
    let initial_hk = Hkdf::<Sha256>::new(Some(salt), dcid);
    let mut client_secret = [0u8; 32];
    hkdf_expand_label(&initial_hk, b"client in", &[], &mut client_secret)?;

    let client_hk = Hkdf::<Sha256>::from_prk(&client_secret).ok()?;
    let mut key = [0u8; 16];
    let mut iv = [0u8; 12];
    let mut hp = [0u8; 16];

    hkdf_expand_label(&client_hk, key_label, &[], &mut key)?;
    hkdf_expand_label(&client_hk, iv_label, &[], &mut iv)?;
    hkdf_expand_label(&client_hk, hp_label, &[], &mut hp)?;

    Some((key, iv, hp))
}

fn hkdf_expand_label(hk: &Hkdf<Sha256>, label: &[u8], context: &[u8], out: &mut [u8]) -> Option<()> {
    let full_label_len = 6 + label.len();
    if full_label_len > 255 || context.len() > 255 {
        return None;
    }

    let mut info = Vec::with_capacity(4 + full_label_len + context.len());
    info.extend_from_slice(&(out.len() as u16).to_be_bytes());
    info.push(full_label_len as u8);
    info.extend_from_slice(b"tls13 ");
    info.extend_from_slice(label);
    info.push(context.len() as u8);
    info.extend_from_slice(context);

    hk.expand(&info, out).ok()
}

fn aes128_ecb_mask(hp_key: &[u8; 16], sample: &[u8]) -> Option<[u8; 16]> {
    if sample.len() != 16 {
        return None;
    }
    let cipher = Aes128::new_from_slice(hp_key).ok()?;
    let mut block = GenericArray::clone_from_slice(sample);
    cipher.encrypt_block(&mut block);
    let mut out = [0u8; 16];
    out.copy_from_slice(&block);
    Some(out)
}

fn read_varint(buf: &[u8], pos: &mut usize) -> Option<u64> {
    let first = *buf.get(*pos)?;
    let prefix = first >> 6;
    let len = 1usize << prefix;
    let slice = buf.get(*pos..*pos + len)?;
    *pos += len;

    let mut val = u64::from(first & 0x3F);
    for &b in &slice[1..] {
        val = (val << 8) | u64::from(b);
    }
    Some(val)
}

fn extract_crypto_stream(frames: &[u8]) -> Option<Vec<u8>> {
    let mut chunks: Vec<(usize, &[u8])> = Vec::new();
    let mut pos = 0;

    while pos < frames.len() {
        let frame_type = frames[pos];
        pos += 1;

        match frame_type {
            // PADDING / PING
            0x00 | 0x01 => continue,
            // CRYPTO frame
            0x06 => {
                let offset = read_varint(frames, &mut pos)? as usize;
                let len = read_varint(frames, &mut pos)? as usize;
                let data = frames.get(pos..pos + len)?;
                pos += len;
                chunks.push((offset, data));
            }
            // ACK (skip ECN/ranges by stopping; CRYPTO always precedes or stands alone in Initial)
            _ => break,
        }
    }

    if chunks.is_empty() {
        return None;
    }

    chunks.sort_by_key(|(offset, _)| *offset);
    let mut assembled = Vec::new();
    let mut cursor = 0usize;

    for (offset, data) in chunks {
        if offset > cursor {
            break;
        }
        let overlap = cursor - offset;
        if overlap < data.len() {
            assembled.extend_from_slice(&data[overlap..]);
            cursor += data.len() - overlap;
        }
    }

    if assembled.is_empty() {
        None
    } else {
        Some(assembled)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn build_tls_handshake_client_hello(sni: &str) -> Vec<u8> {
        let host = sni.as_bytes();
        let mut sni_ext = Vec::new();
        sni_ext.extend_from_slice(&((3 + host.len()) as u16).to_be_bytes());
        sni_ext.push(0x00);
        sni_ext.extend_from_slice(&(host.len() as u16).to_be_bytes());
        sni_ext.extend_from_slice(host);

        let mut exts = Vec::new();
        exts.extend_from_slice(&0x0000u16.to_be_bytes());
        exts.extend_from_slice(&(sni_ext.len() as u16).to_be_bytes());
        exts.extend_from_slice(&sni_ext);

        let mut body = Vec::new();
        body.extend_from_slice(&0x0303u16.to_be_bytes());
        body.extend_from_slice(&[0x11; 32]);
        body.push(0);
        body.extend_from_slice(&2u16.to_be_bytes());
        body.extend_from_slice(&0x1301u16.to_be_bytes());
        body.push(1);
        body.push(0);
        body.extend_from_slice(&(exts.len() as u16).to_be_bytes());
        body.extend_from_slice(&exts);

        let mut hs = Vec::new();
        hs.push(0x01);
        hs.extend_from_slice(&(body.len() as u32).to_be_bytes()[1..4]);
        hs.extend_from_slice(&body);
        hs
    }

    #[test]
    fn extracts_sni_from_encrypted_quic_v1_initial_packet() {
        let dcid = [0x83, 0x94, 0xc8, 0xf0, 0x3e, 0x51, 0x57, 0x08];
        let hs = build_tls_handshake_client_hello("www.youtube.com");

        // CRYPTO frame: type(0x06), offset(0), len(varint 2 bytes), hs
        let mut plaintext = Vec::new();
        plaintext.push(0x06);
        plaintext.push(0x00);
        let len_varint = 0x4000u16 | (hs.len() as u16);
        plaintext.extend_from_slice(&len_varint.to_be_bytes());
        plaintext.extend_from_slice(&hs);
        // Pad enough so sample offset is well within encrypted payload
        plaintext.resize(plaintext.len().max(64), 0x00);

        let (key, iv, hp) =
            derive_initial_keys(&QUIC_V1_SALT, &dcid, b"quic key", b"quic iv", b"quic hp")
                .expect("derive keys");

        let pn: u64 = 1;
        let pn_bytes = [0x00, 0x01]; // 2-byte PN
        let first_unprotected = 0xC1u8; // Long header, fixed bit, Initial(0), pn_len=2 (0x01)

        let payload_len = pn_bytes.len() + plaintext.len() + 16;
        let payload_len_varint = 0x4000u16 | (payload_len as u16);

        let mut aad = Vec::new();
        aad.push(first_unprotected);
        aad.extend_from_slice(&QUIC_V1.to_be_bytes());
        aad.push(dcid.len() as u8);
        aad.extend_from_slice(&dcid);
        aad.push(0); // scid len
        aad.push(0); // token len
        aad.extend_from_slice(&payload_len_varint.to_be_bytes());
        let pn_offset = aad.len();
        aad.extend_from_slice(&pn_bytes);

        let mut nonce = iv;
        let pn_be = pn.to_be_bytes();
        for i in 0..8 {
            nonce[4 + i] ^= pn_be[i];
        }

        let cipher = Aes128Gcm::new_from_slice(&key).expect("cipher");
        let ciphertext = cipher
            .encrypt(
                Nonce::from_slice(&nonce),
                Payload {
                    msg: &plaintext,
                    aad: &aad,
                },
            )
            .expect("encrypt");

        let mut packet = aad;
        packet.extend_from_slice(&ciphertext);

        // Apply header protection
        let sample: [u8; 16] = packet[pn_offset + 4..pn_offset + 20].try_into().unwrap();
        let mask = aes128_ecb_mask(&hp, &sample).expect("mask");
        packet[0] ^= mask[0] & 0x0F;
        packet[pn_offset] ^= mask[1];
        packet[pn_offset + 1] ^= mask[2];

        let domain = parse_quic_initial_sni(&packet).expect("expected QUIC SNI");
        assert_eq!(domain, "www.youtube.com");
    }
}
