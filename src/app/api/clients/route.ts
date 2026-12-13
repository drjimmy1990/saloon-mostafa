import { NextRequest, NextResponse } from 'next/server';
import { getServiceRoleClient } from '@/lib/supabase';
import { getAuthUser } from '@/lib/auth';
import { normalizePhone } from '@/lib/phone';
import { extractChannelBranchId } from '@/lib/channel-branch';

// GET /api/clients?page=1&limit=10&ai_enabled=true&search=john&branchId=...
export async function GET(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const supabase = getServiceRoleClient();
    const searchParams = new URL(request.url).searchParams;
    const ai_enabled = searchParams.get('ai_enabled');
    const pageParam = searchParams.get('page');
    const limitParam = searchParams.get('limit');
    const search = searchParams.get('search')?.trim() || '';
    const platform = searchParams.get('platform')?.trim() || '';
    const branchId = (searchParams.get('branchId') || searchParams.get('branch_id') || '').trim();
    const includeMessages = searchParams.get('include_messages') === 'true';

    const paginated = pageParam !== null && limitParam !== null;
    const page = Math.max(1, parseInt(pageParam || '1', 10));
    const limit = Math.min(100, Math.max(1, parseInt(limitParam || '10', 10)));

    // Fetch Channel & Branch metadata in parallel (small lookup tables) to map channel -> branch
    const [{ data: channelsData }, { data: branchesData }] = await Promise.all([
      supabase.from('Channel').select('id, name, type, variables'),
      supabase.from('Branch').select('id, name, nameAr'),
    ]);

    const branchMap = new Map<string, { id: string; name: string; nameAr: string }>();
    for (const b of branchesData || []) {
      branchMap.set(b.id, { id: b.id, name: b.name || '', nameAr: b.nameAr || b.name || '' });
    }

    const channelBranchMap = new Map<string, string>();
    const branchChannelIds = new Map<string, string[]>();
    const allBranchLinkedChannelIds: string[] = [];
    for (const ch of channelsData || []) {
      const bId = extractChannelBranchId(ch);
      if (bId) {
        channelBranchMap.set(ch.id, bId);
        allBranchLinkedChannelIds.push(ch.id);
        const list = branchChannelIds.get(bId) || [];
        list.push(ch.id);
        branchChannelIds.set(bId, list);
      }
    }

    const selectFields = includeMessages
      ? '*, Channel(name, type), Message(*), Booking(id, branchId)'
      : '*, Channel(name, type), Booking(id, branchId)';

    let query = supabase.from('Client').select(selectFields, paginated ? { count: 'exact' } : undefined).order('last_interaction_at', { ascending: false });
    
    if (ai_enabled !== null) {
      query = query.eq('ai_enabled', ai_enabled === 'true');
    }

    if (platform && platform !== 'all') {
      query = query.eq('platform', platform);
    }

    // Server-side branch filtering when paginated (e.g. Chat infinite scroll)
    if (paginated && branchId && branchId !== 'all') {
      if (branchId === 'unassigned') {
        if (allBranchLinkedChannelIds.length > 0) {
          query = query.or(`channel_id.is.null,channel_id.not.in.(${allBranchLinkedChannelIds.join(',')})`);
        }
      } else {
        const matchingChannels = branchChannelIds.get(branchId) || [];
        if (matchingChannels.length === 0) {
          return NextResponse.json({ data: [], total: 0 });
        }
        query = query.in('channel_id', matchingChannels);
      }
    }

    if (search) {
      const cleanDigits = search.replace(/\D/g, '');
      const phoneFilter = cleanDigits.length >= 7
        ? `phone.ilike.%${cleanDigits.slice(-9)}%,platform_user_id.ilike.%${cleanDigits.slice(-9)}%`
        : `phone.ilike.%${search}%,platform_user_id.ilike.%${search}%`;
      query = query.or(`name.ilike.%${search}%,${phoneFilter}`);
    }

    if (paginated) {
      const from = (page - 1) * limit;
      const to = from + limit - 1;
      query = query.range(from, to);
    }

    const { data: clients, error, count } = await query;

    if (error) throw error;

    // Map Message relation to messages array for frontend compatibility, calculate bookings_count,
    // and attach resolved branch metadata (from Channel.variables.branch_id or client's Bookings)
    let mapped = (clients || []).map((client: any) => {
      const channelBranchId = client.channel_id ? channelBranchMap.get(client.channel_id) || '' : '';
      const bookingBranchIds: string[] = Array.isArray(client.Booking)
        ? client.Booking.map((b: any) => b?.branchId).filter((id: any): id is string => Boolean(id))
        : [];
      const uniqueBranchIds = Array.from(
        new Set([channelBranchId, ...bookingBranchIds].filter(Boolean))
      );
      const primaryBranchId = channelBranchId || bookingBranchIds[0] || null;
      const primaryBranch = primaryBranchId ? branchMap.get(primaryBranchId) : null;

      return {
        ...client,
        platform: client.Channel?.type || client.platform || 'whatsapp',
        messages: client.Message || [],
        bookings_count: client.Booking ? client.Booking.length : 0,
        branchId: primaryBranchId,
        branchIds: uniqueBranchIds,
        branchName: primaryBranch?.name || null,
        branchNameAr: primaryBranch?.nameAr || null,
      };
    });

    if (!paginated && branchId && branchId !== 'all') {
      if (branchId === 'unassigned') {
        mapped = mapped.filter((c: any) => !c.branchId);
      } else {
        mapped = mapped.filter((c: any) => c.branchIds.includes(branchId));
      }
    }

    if (paginated) {
      return NextResponse.json({ data: mapped, total: count ?? 0 });
    }

    return NextResponse.json(mapped);
  } catch (error: any) {
    console.error("Clients GET error:", error?.message || error, error?.details, error?.hint);
    return NextResponse.json({ error: 'Failed to fetch clients' }, { status: 500 });
  }
}

// POST /api/clients
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const body = await request.json();
    const supabase = getServiceRoleClient();
    
    const rawPhone = body.phone || '';
    const phone = rawPhone ? normalizePhone(rawPhone) : '';
    const platform_user_id = body.platform_user_id 
      ? normalizePhone(body.platform_user_id) 
      : phone;

    // Check if client already exists by phone or platform_user_id
    if (phone || platform_user_id) {
      const searchTarget = phone || platform_user_id;
      const last9 = searchTarget.slice(-9);
      const { data: existingClients, error: searchError } = await supabase
        .from('Client')
        .select('id, phone')
        .or(`phone.ilike.%${last9}%,platform_user_id.ilike.%${last9}%`)
        .limit(1);

      if (!searchError && existingClients && existingClients.length > 0) {
        // Update existing client
        const existingId = existingClients[0].id;
        const updateData: any = {};
        if (body.ai_enabled !== undefined) updateData.ai_enabled = body.ai_enabled;
        if (body.name) updateData.name = body.name;
        if (phone && existingClients[0].phone !== phone) updateData.phone = phone;
        if (body.email !== undefined) updateData.email = body.email;
        if (body.address !== undefined) updateData.address = body.address;
        if (body.notes !== undefined) updateData.notes = body.notes;
        
        const { data: updatedClient, error: updateError } = await supabase
          .from('Client')
          .update(updateData)
          .eq('id', existingId)
          .select()
          .single();
          
        if (updateError) throw updateError;
        return NextResponse.json(updatedClient, { status: 200 });
      }
    }

    // Insert new client
    const insertData: any = {
      name: body.name || null,
      phone: phone,
      email: body.email ?? '',
      address: body.address ?? '',
      notes: body.notes ?? '',
      platform_user_id: platform_user_id,
      platform: body.platform ?? 'whatsapp',
    };

    if (body.ai_enabled !== undefined) {
      insertData.ai_enabled = body.ai_enabled;
    }

    const { data: client, error: insertError } = await supabase
      .from('Client')
      .insert(insertData)
      .select()
      .single();

    if (insertError) throw insertError;
    return NextResponse.json(client, { status: 201 });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Failed to create or update client' }, { status: 500 });
  }
}
