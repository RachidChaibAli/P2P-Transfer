import pytest
from starlette.testclient import TestClient

from backend.main import app, manager
from backend.schemas import MAX_MESSAGE_SIZE_BYTES, ClientState, ErrorCode


@pytest.fixture(autouse=True)
def clean_manager():
    manager.sessions.clear()
    manager.display_name_to_id.clear()
    yield
    manager.sessions.clear()
    manager.display_name_to_id.clear()


# ==============================================================================
# 1. State Machine Transitions Matrix (BE-TR-01 to BE-TR-13)
# ==============================================================================

def test_be_tr_01_idle_request_pair_success():
    """BE-TR-01: IDLE peer can request pair with another IDLE peer."""
    client = TestClient(app)
    with client.websocket_connect("/ws") as ws_a, client.websocket_connect("/ws") as ws_b:
        welcome_a = ws_a.receive_json()
        welcome_b = ws_b.receive_json()

        # Peer A requests B
        ws_a.send_json({"type": "request_pair", "target": welcome_b["displayName"]})

        # Target B receives incoming_request
        incoming = ws_b.receive_json()
        assert incoming["type"] == "incoming_request"
        assert incoming["fromSessionId"] == welcome_a["sessionId"]

        # Check internal states in manager
        assert manager.get_by_id(welcome_a["sessionId"]).state == ClientState.OUTGOING_REQUEST
        assert manager.get_by_id(welcome_b["sessionId"]).state == ClientState.INCOMING_REQUEST


def test_be_tr_02_outgoing_request_cannot_request_pair():
    """BE-TR-02: Peer in OUTGOING_REQUEST state cannot request another peer."""
    client = TestClient(app)
    with client.websocket_connect("/ws") as ws_a, client.websocket_connect("/ws") as ws_b, client.websocket_connect("/ws") as ws_c:
        ws_a.receive_json()  # consume welcome
        welcome_b = ws_b.receive_json()
        welcome_c = ws_c.receive_json()

        # A requests B
        ws_a.send_json({"type": "request_pair", "target": welcome_b["sessionId"]})
        ws_b.receive_json()  # B gets incoming_request

        # A tries to request C while waiting for B
        ws_a.send_json({"type": "request_pair", "target": welcome_c["sessionId"]})
        err = ws_a.receive_json()
        assert err["type"] == "error"
        assert err["code"] == ErrorCode.INVALID_STATE
        assert "Cannot request pairing while in state" in err["message"]


def test_be_tr_03_incoming_request_cannot_request_pair():
    """BE-TR-03: Peer in INCOMING_REQUEST state cannot request another peer."""
    client = TestClient(app)
    with client.websocket_connect("/ws") as ws_a, client.websocket_connect("/ws") as ws_b, client.websocket_connect("/ws") as ws_c:
        ws_a.receive_json()  # consume welcome
        welcome_b = ws_b.receive_json()
        welcome_c = ws_c.receive_json()

        # A requests B -> B is in INCOMING_REQUEST
        ws_a.send_json({"type": "request_pair", "target": welcome_b["sessionId"]})
        ws_b.receive_json()  # B gets incoming_request

        # B tries to request C while having pending incoming request
        ws_b.send_json({"type": "request_pair", "target": welcome_c["sessionId"]})
        err = ws_b.receive_json()
        assert err["type"] == "error"
        assert err["code"] == ErrorCode.INVALID_STATE


def test_be_tr_04_paired_cannot_request_pair():
    """BE-TR-04: Peer in PAIRED state cannot request another peer."""
    client = TestClient(app)
    with client.websocket_connect("/ws") as ws_a, client.websocket_connect("/ws") as ws_b, client.websocket_connect("/ws") as ws_c:
        welcome_a = ws_a.receive_json()
        welcome_b = ws_b.receive_json()
        welcome_c = ws_c.receive_json()

        # Pair A and B
        ws_a.send_json({"type": "request_pair", "target": welcome_b["sessionId"]})
        ws_b.receive_json()
        ws_b.send_json({"type": "accept_pair", "fromSessionId": welcome_a["sessionId"]})
        ws_a.receive_json()
        ws_b.receive_json()

        # A tries to pair with C while paired with B
        ws_a.send_json({"type": "request_pair", "target": welcome_c["sessionId"]})
        err = ws_a.receive_json()
        assert err["type"] == "error"
        assert err["code"] == ErrorCode.INVALID_STATE


def test_be_tr_05_cannot_request_self():
    """BE-TR-05: Peer cannot request pairing with themselves."""
    client = TestClient(app)
    with client.websocket_connect("/ws") as ws_a:
        welcome_a = ws_a.receive_json()

        # Request self via sessionId
        ws_a.send_json({"type": "request_pair", "target": welcome_a["sessionId"]})
        err1 = ws_a.receive_json()
        assert err1["type"] == "error"
        assert err1["code"] == ErrorCode.PEER_UNAVAILABLE

        # Request self via displayName
        ws_a.send_json({"type": "request_pair", "target": welcome_a["displayName"]})
        err2 = ws_a.receive_json()
        assert err2["type"] == "error"
        assert err2["code"] == ErrorCode.PEER_UNAVAILABLE


def test_be_tr_06_request_offline_target():
    """BE-TR-06: Requesting a non-existent target returns PEER_UNAVAILABLE."""
    client = TestClient(app)
    with client.websocket_connect("/ws") as ws_a:
        ws_a.receive_json()

        ws_a.send_json({"type": "request_pair", "target": "NonExistentSession123"})
        err = ws_a.receive_json()
        assert err["type"] == "error"
        assert err["code"] == ErrorCode.PEER_UNAVAILABLE


def test_be_tr_07_request_busy_target():
    """BE-TR-07: Requesting a target that is already busy returns PEER_UNAVAILABLE."""
    client = TestClient(app)
    with client.websocket_connect("/ws") as ws_a, client.websocket_connect("/ws") as ws_b, client.websocket_connect("/ws") as ws_c:
        ws_a.receive_json()  # consume welcome
        welcome_b = ws_b.receive_json()
        welcome_c = ws_c.receive_json()

        # B requests C -> B is OUTGOING_REQUEST, C is INCOMING_REQUEST
        ws_b.send_json({"type": "request_pair", "target": welcome_c["sessionId"]})
        ws_c.receive_json()

        # A tries to request B
        ws_a.send_json({"type": "request_pair", "target": welcome_b["sessionId"]})
        err_b = ws_a.receive_json()
        assert err_b["type"] == "error"
        assert err_b["code"] == ErrorCode.PEER_UNAVAILABLE

        # A tries to request C
        ws_a.send_json({"type": "request_pair", "target": welcome_c["sessionId"]})
        err_c = ws_a.receive_json()
        assert err_c["type"] == "error"
        assert err_c["code"] == ErrorCode.PEER_UNAVAILABLE


def test_be_tr_08_accept_pair_successful_transition():
    """BE-TR-08: Target accepts matching initiator, transitions both to PAIRED."""
    client = TestClient(app)
    with client.websocket_connect("/ws") as ws_a, client.websocket_connect("/ws") as ws_b:
        welcome_a = ws_a.receive_json()
        welcome_b = ws_b.receive_json()

        ws_a.send_json({"type": "request_pair", "target": welcome_b["sessionId"]})
        ws_b.receive_json()

        ws_b.send_json({"type": "accept_pair", "fromSessionId": welcome_a["sessionId"]})

        msg_a = ws_a.receive_json()
        msg_b = ws_b.receive_json()

        assert msg_a["type"] == "pair_accepted"
        assert msg_a["peerId"] == welcome_b["sessionId"]
        assert msg_a["initiator"] is True

        assert msg_b["type"] == "pair_accepted"
        assert msg_b["peerId"] == welcome_a["sessionId"]
        assert msg_b["initiator"] is False

        assert manager.get_by_id(welcome_a["sessionId"]).state == ClientState.PAIRED
        assert manager.get_by_id(welcome_b["sessionId"]).state == ClientState.PAIRED


def test_be_tr_09_accept_pair_wrong_initiator_id():
    """BE-TR-09: Target accepts with a mismatched initiator ID -> INVALID_STATE."""
    client = TestClient(app)
    with client.websocket_connect("/ws") as ws_a, client.websocket_connect("/ws") as ws_b:
        ws_a.receive_json()  # consume welcome
        welcome_b = ws_b.receive_json()

        ws_a.send_json({"type": "request_pair", "target": welcome_b["sessionId"]})
        ws_b.receive_json()

        # B accepts with a different ID
        ws_b.send_json({"type": "accept_pair", "fromSessionId": "random-wrong-id"})
        err = ws_b.receive_json()
        assert err["type"] == "error"
        assert err["code"] == ErrorCode.INVALID_STATE


def test_be_tr_10_accept_pair_when_not_in_incoming_request():
    """BE-TR-10: Accepting pair while in IDLE state -> INVALID_STATE."""
    client = TestClient(app)
    with client.websocket_connect("/ws") as ws:
        ws.receive_json()

        ws.send_json({"type": "accept_pair", "fromSessionId": "random-id"})
        err = ws.receive_json()
        assert err["type"] == "error"
        assert err["code"] == ErrorCode.INVALID_STATE


def test_be_tr_11_reject_pair_returns_both_to_idle():
    """BE-TR-11: Target rejects request, both return to IDLE."""
    client = TestClient(app)
    with client.websocket_connect("/ws") as ws_a, client.websocket_connect("/ws") as ws_b:
        welcome_a = ws_a.receive_json()
        welcome_b = ws_b.receive_json()

        ws_a.send_json({"type": "request_pair", "target": welcome_b["sessionId"]})
        ws_b.receive_json()

        ws_b.send_json({"type": "reject_pair", "fromSessionId": welcome_a["sessionId"]})

        rej_a = ws_a.receive_json()
        assert rej_a["type"] == "pair_rejected"
        assert rej_a["fromSessionId"] == welcome_b["sessionId"]

        assert manager.get_by_id(welcome_a["sessionId"]).state == ClientState.IDLE
        assert manager.get_by_id(welcome_b["sessionId"]).state == ClientState.IDLE


def test_be_tr_12_leave_pair_resets_both_to_idle():
    """BE-TR-12: Either peer sends leave_pair, both return to IDLE and partner is notified."""
    client = TestClient(app)
    with client.websocket_connect("/ws") as ws_a, client.websocket_connect("/ws") as ws_b:
        welcome_a = ws_a.receive_json()
        welcome_b = ws_b.receive_json()

        # Pair them
        ws_a.send_json({"type": "request_pair", "target": welcome_b["sessionId"]})
        ws_b.receive_json()
        ws_b.send_json({"type": "accept_pair", "fromSessionId": welcome_a["sessionId"]})
        ws_a.receive_json()
        ws_b.receive_json()

        # Peer A leaves
        ws_a.send_json({"type": "leave_pair"})

        disc_b = ws_b.receive_json()
        assert disc_b["type"] == "peer_disconnected"
        assert "left the session" in disc_b["message"]

        assert manager.get_by_id(welcome_a["sessionId"]).state == ClientState.IDLE
        assert manager.get_by_id(welcome_b["sessionId"]).state == ClientState.IDLE


def test_be_tr_13_leave_pair_when_idle_is_safe_noop():
    """BE-TR-13: Sending leave_pair when in IDLE is a safe no-op."""
    client = TestClient(app)
    with client.websocket_connect("/ws") as ws:
        welcome = ws.receive_json()
        ws.send_json({"type": "leave_pair"})
        assert manager.get_by_id(welcome["sessionId"]).state == ClientState.IDLE


# ==============================================================================
# 2. Disconnection Cascades (BE-DISC-01 to BE-DISC-04)
# ==============================================================================

def test_be_disc_01_requester_disconnects_during_outgoing_request():
    """BE-DISC-01: If requester drops while target has incoming modal, target is reset and notified."""
    client = TestClient(app)
    with client.websocket_connect("/ws") as ws_b:
        welcome_b = ws_b.receive_json()

        with client.websocket_connect("/ws") as ws_a:
            welcome_a = ws_a.receive_json()
            ws_a.send_json({"type": "request_pair", "target": welcome_b["sessionId"]})
            ws_b.receive_json()  # incoming_request
            # ws_a closes connection here upon exiting with-block

        # Target B should receive pair_rejected because initiator dropped
        rej_b = ws_b.receive_json()
        assert rej_b["type"] == "pair_rejected"
        assert rej_b["fromSessionId"] == welcome_a["sessionId"]
        assert "disconnected" in rej_b["message"].lower()

        assert manager.get_by_id(welcome_b["sessionId"]).state == ClientState.IDLE


def test_be_disc_02_target_disconnects_during_incoming_request():
    """BE-DISC-02: If target drops while requester is waiting, requester is reset and notified."""
    client = TestClient(app)
    with client.websocket_connect("/ws") as ws_a:
        welcome_a = ws_a.receive_json()

        with client.websocket_connect("/ws") as ws_b:
            welcome_b = ws_b.receive_json()
            ws_a.send_json({"type": "request_pair", "target": welcome_b["sessionId"]})
            ws_b.receive_json()  # incoming_request
            # ws_b closes connection here upon exiting with-block

        # Requester A should receive pair_rejected because target dropped
        rej_a = ws_a.receive_json()
        assert rej_a["type"] == "pair_rejected"
        assert rej_a["fromSessionId"] == welcome_b["sessionId"]
        assert "disconnected" in rej_a["message"].lower()

        assert manager.get_by_id(welcome_a["sessionId"]).state == ClientState.IDLE


def test_be_disc_03_partner_disconnects_during_active_pair():
    """BE-DISC-03: When one paired partner drops socket, the surviving peer receives peer_disconnected."""
    client = TestClient(app)
    with client.websocket_connect("/ws") as ws_b:
        welcome_b = ws_b.receive_json()

        with client.websocket_connect("/ws") as ws_a:
            welcome_a = ws_a.receive_json()
            ws_a.send_json({"type": "request_pair", "target": welcome_b["sessionId"]})
            ws_b.receive_json()
            ws_b.send_json({"type": "accept_pair", "fromSessionId": welcome_a["sessionId"]})
            ws_a.receive_json()
            ws_b.receive_json()
            # ws_a disconnects here

        disc_b = ws_b.receive_json()
        assert disc_b["type"] == "peer_disconnected"
        assert "disconnected" in disc_b["message"].lower()

        assert manager.get_by_id(welcome_b["sessionId"]).state == ClientState.IDLE


def test_be_disc_04_reconnected_client_gets_unique_session():
    """BE-DISC-04: Reconnecting creates an entirely new unique session and display name."""
    client = TestClient(app)
    with client.websocket_connect("/ws") as ws1:
        w1 = ws1.receive_json()

    # ws1 has closed, verifying it was cleaned up
    assert manager.get_by_id(w1["sessionId"]) is None
    assert len(manager.sessions) == 0

    with client.websocket_connect("/ws") as ws2:
        w2 = ws2.receive_json()
        assert w1["sessionId"] != w2["sessionId"]
        assert len(manager.sessions) == 1
        assert manager.get_by_id(w2["sessionId"]) is not None

    # After ws2 disconnects, cleaned up again
    assert len(manager.sessions) == 0


# ==============================================================================
# 3. Security & Boundary Enforcements (BE-SEC-01 to BE-SEC-05)
# ==============================================================================

def test_be_sec_01_exact_64kb_payload_accepted():
    """BE-SEC-01: A valid JSON payload of exactly 64 KB (MAX_MESSAGE_SIZE_BYTES) is accepted."""
    client = TestClient(app)
    with client.websocket_connect("/ws") as ws_a, client.websocket_connect("/ws") as ws_b:
        welcome_a = ws_a.receive_json()
        welcome_b = ws_b.receive_json()

        # Pair A and B
        ws_a.send_json({"type": "request_pair", "target": welcome_b["sessionId"]})
        ws_b.receive_json()
        ws_b.send_json({"type": "accept_pair", "fromSessionId": welcome_a["sessionId"]})
        ws_a.receive_json()
        ws_b.receive_json()

        # Construct a signal payload whose JSON string is exactly MAX_MESSAGE_SIZE_BYTES
        # Structure: {"type":"signal","signalType":"offer","payload":{"d":"<filler>"}}
        prefix = '{"type":"signal","signalType":"offer","payload":{"d":"'
        suffix = '"}}'
        needed_filler = MAX_MESSAGE_SIZE_BYTES - len(prefix) - len(suffix)
        exact_64k_msg = prefix + ("a" * needed_filler) + suffix
        assert len(exact_64k_msg.encode("utf-8")) == MAX_MESSAGE_SIZE_BYTES

        ws_a.send_text(exact_64k_msg)
        sig_b = ws_b.receive_json()
        assert sig_b["type"] == "signal"
        assert len(sig_b["payload"]["d"]) == needed_filler


def test_be_sec_02_payload_exceeding_64kb_rejected():
    """BE-SEC-02: A payload exceeding 64 KB by even 1 byte is dropped with INVALID_MESSAGE."""
    client = TestClient(app)
    with client.websocket_connect("/ws") as ws:
        ws.receive_json()

        oversized_msg = "x" * (MAX_MESSAGE_SIZE_BYTES + 1)
        ws.send_text(oversized_msg)

        err = ws.receive_json()
        assert err["type"] == "error"
        assert err["code"] == ErrorCode.INVALID_MESSAGE
        assert "payload too large" in err["message"].lower()


def test_be_sec_03_malformed_non_json_string_rejected():
    """BE-SEC-03: Sending non-JSON raw strings is rejected with INVALID_MESSAGE."""
    client = TestClient(app)
    with client.websocket_connect("/ws") as ws:
        ws.receive_json()

        ws.send_text("THIS IS NOT JSON {[[")
        err = ws.receive_json()
        assert err["type"] == "error"
        assert err["code"] == ErrorCode.INVALID_MESSAGE
        assert "malformed json" in err["message"].lower()


def test_be_sec_04_missing_or_unknown_type_field_rejected():
    """BE-SEC-04: Sending JSON without valid schema is rejected with INVALID_MESSAGE."""
    client = TestClient(app)
    with client.websocket_connect("/ws") as ws:
        ws.receive_json()

        # Missing 'type' field
        ws.send_json({"foo": "bar"})
        err1 = ws.receive_json()
        assert err1["type"] == "error"
        assert err1["code"] == ErrorCode.INVALID_MESSAGE

        # Invalid type value
        ws.send_json({"type": "hack_server"})
        err2 = ws.receive_json()
        assert err2["type"] == "error"
        assert err2["code"] == ErrorCode.INVALID_MESSAGE


def test_be_sec_05_case_insensitive_display_name_lookup():
    """BE-SEC-05: Target lookups match regardless of uppercase, lowercase, or mixed casing."""
    client = TestClient(app)
    with client.websocket_connect("/ws") as ws_a, client.websocket_connect("/ws") as ws_b:
        welcome_a = ws_a.receive_json()
        welcome_b = ws_b.receive_json()
        name_b = welcome_b["displayName"]

        # Request using UPPERCASE target name
        ws_a.send_json({"type": "request_pair", "target": name_b.upper()})
        inc1 = ws_b.receive_json()
        assert inc1["type"] == "incoming_request"
        assert inc1["fromSessionId"] == welcome_a["sessionId"]
        ws_b.send_json({"type": "reject_pair", "fromSessionId": welcome_a["sessionId"]})
        ws_a.receive_json()  # pair_rejected

        # Request using lowercase target name
        ws_a.send_json({"type": "request_pair", "target": name_b.lower()})
        inc2 = ws_b.receive_json()
        assert inc2["type"] == "incoming_request"
        assert inc2["fromSessionId"] == welcome_a["sessionId"]
