use aztec::{
    event::{event_interface::EventInterface, EventSelector},
    protocol::{address::AztecAddress, traits::Serialize},
};

// The sizes the test environment answers with. They are private to aztec-nr, as is its own binding of this oracle.
global MAX_PRIVATE_EVENTS_PER_QUERY: u32 = 5;
global MAX_EVENT_SERIALIZATION_LENGTH: u32 = 10;

type ReceivedEvents = BoundedVec<BoundedVec<Field, MAX_EVENT_SERIALIZATION_LENGTH>, MAX_PRIVATE_EVENTS_PER_QUERY>;

#[oracle(aztec_txe_getPrivateEvents)]
unconstrained fn get_private_events_oracle(
    selector: EventSelector,
    contract_address: AztecAddress,
    scope: AztecAddress,
) -> ReceivedEvents {}

pub unconstrained fn private_events_received_by<Event>(
    contract_address: AztecAddress,
    scope: AztecAddress,
) -> ReceivedEvents
where
    Event: EventInterface,
{
    get_private_events_oracle(Event::get_event_type_id(), contract_address, scope)
}

pub unconstrained fn was_received<Event>(events: ReceivedEvents, event: Event) -> bool
where
    Event: Serialize,
{
    events.any(|received| received == BoundedVec::from_array(event.serialize()))
}
