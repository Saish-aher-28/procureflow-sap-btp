import com.sap.gateway.ip.core.customdev.util.Message
import groovy.json.JsonOutput
import groovy.json.JsonSlurper

Message processData(Message message) {
    def source = new JsonSlurper().parseText(message.getBody(String))
    def expected = message.getProperty('supplierCode')
    if (!(expected instanceof String) || !(expected ==~ /[A-Z0-9-]{2,20}/) ||
        source.id != expected || !(source.displayName instanceof String) ||
        !source.displayName.trim() || !(source.enabled instanceof Boolean)) {
        throw new IllegalArgumentException('Supplier profile validation failed')
    }
    message.setHeader('Content-Type', 'application/json')
    message.setBody(JsonOutput.toJson([
        supplierCode: expected,
        supplierName: source.displayName.trim(),
        contactEmail: source.email,
        contactPhone: source.phone,
        address: source.streetAddress,
        active: source.enabled
    ]))
    return message
}
