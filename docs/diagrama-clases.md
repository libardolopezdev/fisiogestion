# Diagrama de clases — FisioGestión

Base: `origin/main`, commit `4b18c85`. Se representan las nueve clases de `src/domain`; los getters se muestran como propiedades públicas y se omiten constructores y modificadores readonly para facilitar la lectura. Las asociaciones punteadas representan referencias por identificador, no objetos contenidos.

```mermaid
classDiagram
direction TB
class Patient {
  -string _id
  -string _documentType
  -string _documentNumber
  -string _firstName
  -string _lastName
  -string _dob
  -string _phone
  -string _email
  -string _address
  -string _municipality
  -string _emergencyContact
  -string _emergencyPhone
  -boolean _isActive
  -Partial~PatientRow~ _extra
  +id
  +documentType
  +documentNumber
  +firstName
  +lastName
  +phone
  +email
  +address
  +municipality
  +isActive
  +fullName
  +documentLabel
  +age
  +hasEmergencyContact
  +whatsappLink(message: string)
  +fromRow(row: PatientRow) $
  +toRow()
}
class Payment {
  -string _id
  -string _patientId
  -string _appointmentId
  -string _planId
  -number _amount
  -string _method
  -string _date
  +id
  +patientId
  +appointmentId
  +planId
  +amount
  +method
  +date
  +isLoose
  +appliesToPlan(planId: string)
  +fromRow(row: PaymentRow) $
  +toRow()
}
class TreatmentPlan {
  -string _id
  -string _patientId
  -string _name
  -number _totalSessions
  -number _totalFee
  -string _expiresAt?
  -string _serviceId?
  -number _completedSessions
  -number _paidAmount
  +id
  +patientId
  +name
  +totalSessions
  +completedSessions
  +totalFee
  +paidAmount
  +remainingSessions
  +pendingBalance
  +progressPct
  +status
  +isExpired
  +serviceId
  +serviceIdFor(requestedServiceId: string)
  +registerPayment(amount: number)
  +registerSession()
  +fromRow(row: PatientPlan) $
  +toRow()
}
class Visit {
  <<abstract>>
  #string _id
  #string _patientId
  #string _serviceId
  #string _planId
  #string _startTime
  #string _endTime
  #ApptStatus _status
  #string _address
  #number _price
  +id
  +patientId
  +serviceId
  +planId
  +startTime
  +endTime
  +status
  +price
  +sessionMinutes
  +isLoose
  +isAttended
  +overlaps(other: Visit)
  +priceFor(service: ServiceItem)
  +modality
  +rateKey
  +blockedMinutes
  +locationLabel
  +toRow()
  +rangesOverlap(startA, endA, startB, endB)$
  +rateKeyFor(modality: Modality, subLocation : string) $
  +fromRow(row: Appointment) $
}
class OfficeVisit {
  +modality
  +rateKey
  +blockedMinutes
  +locationLabel
  +toRow()
}
class HomeVisit {
  -"medellin" / "otros" _subLocation
  -number _travelTime
  +subLocation
  +travelTime
  +modality
  +rateKey
  +blockedMinutes
  +locationLabel
  +toRow()
}
class VirtualVisit {
  -string _meetingLink
  +meetingLink
  +modality
  +rateKey
  +blockedMinutes
  +locationLabel
  +toRow()
}
class ClinicalRecord {
  <<abstract>>
  #string _id
  #string _patientId
  #string _date
  #string / null _signedAt
  #boolean _isLocked
  #string / null _integrityHash
  #string / null _signedBy
  +id
  +patientId
  +date
  +signedAt
  +signedBy
  +integrityHash
  +isSigned
  +isLocked
  +isEditable
  +sign(signedBy: string, integrityHash: string)
  +assertEditable()
  +collection
  +summary
  +validate()
}
class EvaluationRecord {
  -Evaluation["type"] _type
  -Record _clinicalData
  -string / null _patientSignature
  +type
  +clinicalData
  +patientSignature
  +collection
  +summary
  +validate()
  +fromRow(row: Evaluation) $
  +toRow()
}
class EncounterRecord {
  -string _appointmentId
  -number _painScore
  -string[] _quickObservations
  -string _freeNote
  +appointmentId
  +painScore
  +quickObservations
  +freeNote
  +collection
  +summary
  +validate()
  +fromRow(row: Encounter) $
  +toRow()
}
Visit <|-- OfficeVisit
Visit <|-- HomeVisit
Visit <|-- VirtualVisit
ClinicalRecord <|-- EvaluationRecord
ClinicalRecord <|-- EncounterRecord
Visit ..> Patient : patientId
TreatmentPlan ..> Patient : patientId
Payment ..> Patient : patientId
ClinicalRecord ..> Patient : patientId
Visit ..> TreatmentPlan : planId opcional
Payment ..> TreatmentPlan : planId opcional
Payment ..> Visit : appointmentId opcional
EncounterRecord ..> Visit : appointmentId
```

## Interpretación

- **Encapsulación:** atributos privados o protegidos; getters y operaciones controladas.
- **Abstracción y herencia:** `Visit` y `ClinicalRecord` definen contratos comunes para sus subclases.
- **Polimorfismo:** las modalidades implementan tarifas, ubicación y tiempo bloqueado; los registros clínicos implementan validación, resumen y colección.
- **Persistencia:** `fromRow` y `toRow` convierten entre objetos de dominio y estructuras de datos. Las correcciones de evolución se almacenan aparte y no constituyen una clase de `src/domain`.
- **Relaciones:** los identificadores vinculan pacientes, planes, citas, pagos y registros clínicos; no se presupone composición ni integridad referencial automática.
